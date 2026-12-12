
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getSupabaseAdmin } from "../../../lib/server/supabase-admin";

type CartLine = {
  productId: string;
  variantId: string;
  quantity: number;
};

type RecipientInput = {
  name?: string;
  address1?: string;
  address2?: string;
  city?: string;
  state_code?: string;
  zip?: string;
  country_code?: string;
  phone?: string;
  email?: string;
};

type ProductRow = {
  id: string;
  name: string;
  product_type: string;
  price: number | string;
  currency: string;
  status: string;
  fulfillment_provider: string | null;
  product_variants: {
    id: string;
    price_override: number | string | null;
    is_active: boolean;
    printful_catalog_variant_id: number | string | null;
  }[] | null;
};

type PrintfulRate = {
  shipping?: string;
  shipping_method_name?: string;
  rate?: string;
  currency?: string;
  min_delivery_days?: number;
  max_delivery_days?: number;
  min_delivery_date?: string;
  max_delivery_date?: string;
  shipments?: {
    customs_fees_possible?: boolean;
  }[];
};

type PrintfulResponse = {
  data?: PrintfulRate[];
  detail?: string;
  title?: string;
};

const clean = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json() as {
      items?: CartLine[];
      recipient?: RecipientInput;
    };

    if (
      !Array.isArray(body.items) ||
      body.items.length === 0 ||
      body.items.length > 50
    ) {
      return Response.json(
        { error: "Your cart is empty or invalid." },
        { status: 400 }
      );
    }

    for (const item of body.items) {
      if (
        typeof item.productId !== "string" ||
        typeof item.variantId !== "string" ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 10
      ) {
        return Response.json(
          { error: "One or more cart items are invalid." },
          { status: 400 }
        );
      }
    }

    const recipient = body.recipient;

    if (!recipient || typeof recipient !== "object") {
      return Response.json(
        { error: "Delivery address is required." },
        { status: 400 }
      );
    }

    const shippingAddress = {
      name: clean(recipient.name),
      address1: clean(recipient.address1),
      address2: clean(recipient.address2),
      city: clean(recipient.city),
      state_code: clean(recipient.state_code).toUpperCase(),
      zip: clean(recipient.zip),
      country_code: clean(recipient.country_code).toUpperCase(),
      phone: clean(recipient.phone),
      email: clean(recipient.email),
    };

    if (
      !shippingAddress.name ||
      !shippingAddress.address1 ||
      !shippingAddress.city ||
      !shippingAddress.zip ||
      !/^[A-Z]{2}$/.test(shippingAddress.country_code)
    ) {
      return Response.json(
        { error: "Please provide a valid delivery address." },
        { status: 400 }
      );
    }

    if (
      ["US", "CA", "AU"].includes(shippingAddress.country_code) &&
      !shippingAddress.state_code
    ) {
      return Response.json(
        { error: "State or province is required for this destination." },
        { status: 400 }
      );
    }

    const productIds = [
      ...new Set(body.items.map((item) => item.productId))
    ];

    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase
      .from("products")
      .select(`
        id,
        name,
        product_type,
        price,
        currency,
        status,
        fulfillment_provider,
        product_variants (
          id,
          price_override,
          is_active,
          printful_catalog_variant_id
        )
      `)
      .in("id", productIds)
      .eq("status", "active");

    if (error) {
      console.error("Shipping quote database error:", error);

      return Response.json(
        { error: "Unable to verify your cart." },
        { status: 500 }
      );
    }

    const products = (data ?? []) as unknown as ProductRow[];

    const productMap = new Map(
      products.map((product) => [product.id, product])
    );

    const orderItems: {
      source: "catalog";
      catalog_variant_id: number;
      quantity: number;
    }[] = [];

    for (const item of body.items) {
      const product = productMap.get(item.productId);

      if (!product) {
        return Response.json(
          { error: "A product is no longer available." },
          { status: 400 }
        );
      }

      const variant = product.product_variants?.find(
        (v) => v.id === item.variantId && v.is_active === true
      );

      if (!variant) {
        return Response.json(
          { error: "A selected product variant is unavailable." },
          { status: 400 }
        );
      }

      if (product.product_type === "digital") {
        continue;
      }

      if (product.product_type !== "physical") {
        return Response.json(
          { error: "This product type is not supported at checkout." },
          { status: 400 }
        );
      }

      if (product.fulfillment_provider !== "printful") {
        return Response.json(
          { error: "A physical product has no supported shipping provider." },
          { status: 400 }
        );
      }

      const catalogVariantId = Number(
        variant.printful_catalog_variant_id
      );

      if (
        !Number.isSafeInteger(catalogVariantId) ||
        catalogVariantId <= 0
      ) {
        return Response.json(
          { error: "A product variant is not connected to Printful." },
          { status: 400 }
        );
      }

      if (String(product.currency).toUpperCase() !== "USD") {
        return Response.json(
          { error: "Shipping currently supports USD products only." },
          { status: 400 }
        );
      }

      orderItems.push({
        source: "catalog",
        catalog_variant_id: catalogVariantId,
        quantity: item.quantity,
      });
    }

    // Digital-only carts do not require physical shipping.
    if (orderItems.length === 0) {
      return Response.json({
        success: true,
        shippingRequired: false,
        currency: "USD",
        rates: [],
      });
    }

    const token = env.PRINTFUL_API_TOKEN;

    if (!token) {
      return Response.json(
        { error: "Printful API credentials are missing." },
        { status: 500 }
      );
    }

    const printfulResponse = await fetch(
      "https://api.printful.com/v2/shipping-rates",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          recipient: shippingAddress,
          order_items: orderItems,
          currency: "USD",
        }),
      }
    );

    const result = await printfulResponse.json() as PrintfulResponse;

    if (!printfulResponse.ok) {
      console.error("Printful shipping error:", result);

      return Response.json(
        {
          error:
            result.detail ||
            result.title ||
            "Printful could not calculate shipping rates.",
        },
        { status: 502 }
      );
    }

    const rates = (result.data ?? [])
      .map((rate) => ({
        method: rate.shipping,
        name: rate.shipping_method_name,
        amount: Number(rate.rate),
        currency: rate.currency || "USD",
        minDeliveryDays: rate.min_delivery_days,
        maxDeliveryDays: rate.max_delivery_days,
        minDeliveryDate: rate.min_delivery_date,
        maxDeliveryDate: rate.max_delivery_date,
        customsFeesPossible:
          rate.shipments?.some(
            (shipment) => shipment.customs_fees_possible === true
          ) ?? false,
      }))
      .filter(
        (rate) =>
          typeof rate.method === "string" &&
          Number.isFinite(rate.amount) &&
          rate.amount >= 0
      );

    if (rates.length === 0) {
      return Response.json(
        { error: "No shipping methods are available for this address." },
        { status: 422 }
      );
    }

    return Response.json({
      success: true,
      shippingRequired: true,
      currency: "USD",
      rates,
    });

  } catch (error) {
    console.error("Shipping rates error:", error);

    return Response.json(
      { error: "Something went wrong calculating shipping." },
      { status: 500 }
    );
  }
};

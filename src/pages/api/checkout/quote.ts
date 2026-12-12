
import type { APIRoute } from "astro";
import { getSupabaseAdmin } from "../../../lib/server/supabase-admin";

type CartLine = {
  productId: string;
  variantId: string;
  quantity: number;
};

type ProductRow = {
  id: string;
  name: string;
  slug: string;
  product_type: string;
  price: number | string;
  currency: string;
  status: string;
  image_url: string | null;
  fulfillment_provider: string | null;
  product_variants: {
    id: string;
    size: string | null;
    color: string | null;
    price_override: number | string | null;
    is_active: boolean;
    printful_catalog_variant_id: number | string | null;
  }[] | null;
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json() as {
      items?: CartLine[];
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

    const items = body.items;

    for (const item of items) {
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

    const productIds = [
      ...new Set(items.map((item) => item.productId))
    ];

    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase
      .from("products")
      .select(`
        id,
        name,
        slug,
        description,
        product_type,
        price,
        currency,
        status,
        image_url,
        fulfillment_provider,
        product_variants (
          id,
          size,
          color,
          price_override,
          is_active,
          printful_catalog_variant_id
        )
      `)
      .in("id", productIds)
      .eq("status", "active");

    if (error) {
      console.error("Cart quote database error:", error);
      return Response.json(
        { error: "Unable to verify your cart." },
        { status: 500 }
      );
    }

    const products = (data ?? []) as unknown as ProductRow[];

    const productMap = new Map(
      products.map((product) => [product.id, product])
    );

    const verifiedItems = [];
    let subtotal = 0;
    let itemCount = 0;

    for (const item of items) {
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

      const unitPrice = Number(
        variant.price_override ?? product.price
      );

      const currency = String(product.currency || "USD").toUpperCase();

      if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
        return Response.json(
          { error: "A product has an invalid price." },
          { status: 400 }
        );
      }

      if (currency !== "USD") {
        return Response.json(
          { error: "Checkout currently supports USD products only." },
          { status: 400 }
        );
      }

      const lineTotal = Math.round(
        unitPrice * item.quantity * 100
      ) / 100;

      subtotal += lineTotal;
      itemCount += item.quantity;

      verifiedItems.push({
        productId: product.id,
        variantId: variant.id,
        name: product.name,
        slug: product.slug,
        productType: product.product_type,
        fulfillmentProvider: product.fulfillment_provider,
        image: product.image_url,
        size: variant.size,
        color: variant.color,
        quantity: item.quantity,
        unitPrice,
        lineTotal,
        currency
      });
    }

    subtotal = Math.round(subtotal * 100) / 100;

    return Response.json({
      success: true,
      currency: "USD",
      itemCount,
      subtotal,
      items: verifiedItems
    });

  } catch (error) {
    console.error("Cart quote error:", error);

    return Response.json(
      { error: "Something went wrong verifying your cart." },
      { status: 500 }
    );
  }
};

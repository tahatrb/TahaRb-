
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getSupabaseAdmin } from "../../../lib/server/supabase-admin";

export const prerender = false;

interface Env {
  PAYPAL_CLIENT_ID: string;
  PAYPAL_CLIENT_SECRET: string;
  PAYPAL_MODE: string;
  PRINTFUL_API_TOKEN: string;
}

type CartLine = {
  productId: string;
  variantId: string;
  quantity: number;
};

type RecipientInput = {
  name?: string;
  email?: string;
  phone?: string;
  address1?: string;
  address2?: string;
  city?: string;
  state_code?: string;
  zip?: string;
  country_code?: string;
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
  shipments?: {
    customs_fees_possible?: boolean;
  }[];
};

type PrintfulResponse = {
  data?: PrintfulRate[];
  detail?: string;
  title?: string;
};

type PayPalAuthResponse = {
  access_token?: string;
};

type PayPalOrderResponse = {
  id?: string;
  links?: {
    href: string;
    rel: string;
  }[];
};

type VerifiedItem = {
  productId: string;
  variantId: string;
  name: string;
  productType: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
};

const clean = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

const money = (cents: number): string =>
  (cents / 100).toFixed(2);

function isCartLine(value: unknown): value is CartLine {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const item = value as Record<string, unknown>;

  return (
    typeof item.productId === "string" &&
    typeof item.variantId === "string" &&
    Number.isInteger(item.quantity) &&
    Number(item.quantity) >= 1 &&
    Number(item.quantity) <= 10
  );
}

export const POST: APIRoute = async ({ request }) => {
  let pendingOrderId: string | null = null;

  try {
    const runtimeEnv = env as unknown as Env;

    // Only allow Sandbox until the complete checkout is tested.
    const paypalMode = runtimeEnv.PAYPAL_MODE?.trim().toLowerCase();
    const baseUrl =
      paypalMode === "live"
        ? "https://api-m.paypal.com"
        : paypalMode === "sandbox"
          ? "https://api-m.sandbox.paypal.com"
          : null;

    if (
      !baseUrl ||
      !runtimeEnv.PAYPAL_CLIENT_ID ||
      !runtimeEnv.PAYPAL_CLIENT_SECRET
    ) {
      return Response.json(
        {
          error:
            "PayPal is not configured. Set PAYPAL_MODE to sandbox or live and provide matching credentials.",
        },
        { status: 503 }
      );
    }

    const body = await request.json() as {
      items?: unknown;
      recipient?: RecipientInput;
      shippingMethod?: string;
    };

    if (
      !Array.isArray(body.items) ||
      body.items.length === 0 ||
      body.items.length > 50 ||
      !body.items.every(isCartLine)
    ) {
      return Response.json(
        { error: "Your cart is empty or invalid." },
        { status: 400 }
      );
    }

    const recipientInput = body.recipient;

    if (
      !recipientInput ||
      typeof recipientInput !== "object"
    ) {
      return Response.json(
        { error: "Delivery information is required." },
        { status: 400 }
      );
    }

    const recipient = {
      name: clean(recipientInput.name),
      email: clean(recipientInput.email),
      phone: clean(recipientInput.phone),
      address1: clean(recipientInput.address1),
      address2: clean(recipientInput.address2),
      city: clean(recipientInput.city),
      state_code: clean(recipientInput.state_code).toUpperCase(),
      zip: clean(recipientInput.zip),
      country_code: clean(recipientInput.country_code).toUpperCase(),
    };

    if (
      !recipient.name ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.email) ||
      !recipient.address1 ||
      !recipient.city ||
      !recipient.zip ||
      !/^[A-Z]{2}$/.test(recipient.country_code)
    ) {
      return Response.json(
        { error: "Please provide valid contact and delivery information." },
        { status: 400 }
      );
    }

    if (
      ["US", "CA", "AU"].includes(recipient.country_code) &&
      !recipient.state_code
    ) {
      return Response.json(
        { error: "State or province is required for this destination." },
        { status: 400 }
      );
    }

    // Verify all products and prices directly against Supabase.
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
      console.error("PayPal cart verification error:", error);

      return Response.json(
        { error: "Unable to verify your cart." },
        { status: 500 }
      );
    }

    const products = (data ?? []) as unknown as ProductRow[];

    const productMap = new Map(
      products.map((product) => [product.id, product])
    );

    const verifiedItems: VerifiedItem[] = [];

    const printfulItems: {
      source: "catalog";
      catalog_variant_id: number;
      quantity: number;
    }[] = [];

    let subtotalCents = 0;

    for (const item of body.items) {
      const product = productMap.get(item.productId);

      if (!product) {
        return Response.json(
          { error: "A product is no longer available." },
          { status: 400 }
        );
      }

      const variant = product.product_variants?.find(
        (entry) =>
          entry.id === item.variantId &&
          entry.is_active === true
      );

      if (!variant) {
        return Response.json(
          { error: "A selected product variant is unavailable." },
          { status: 400 }
        );
      }

      const rawPrice = Number(
        variant.price_override ?? product.price
      );

      if (
        !Number.isFinite(rawPrice) ||
        rawPrice <= 0 ||
        String(product.currency).toUpperCase() !== "USD"
      ) {
        return Response.json(
          { error: "A product has an invalid price or currency." },
          { status: 400 }
        );
      }

      if (
        product.product_type !== "physical" &&
        product.product_type !== "digital"
      ) {
        return Response.json(
          { error: "This product type is not supported." },
          { status: 400 }
        );
      }

      const unitPriceCents = Math.round(rawPrice * 100);
      const lineTotalCents = unitPriceCents * item.quantity;

      subtotalCents += lineTotalCents;

      verifiedItems.push({
        productId: product.id,
        variantId: variant.id,
        name: product.name,
        productType: product.product_type,
        quantity: item.quantity,
        unitPriceCents,
        lineTotalCents,
      });

      if (product.product_type === "physical") {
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

        printfulItems.push({
          source: "catalog",
          catalog_variant_id: catalogVariantId,
          quantity: item.quantity,
        });
      }
    }

    // Recalculate shipping directly with Printful.
let shippingCents = 0;
let selectedShippingMethod: string | null = null;

    if (printfulItems.length > 0) {
      const token = runtimeEnv.PRINTFUL_API_TOKEN;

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
            recipient,
            order_items: printfulItems,
            currency: "USD",
          }),
        }
      );

      const printfulResult =
        await printfulResponse.json() as PrintfulResponse;

      if (!printfulResponse.ok) {
        console.error(
          "PayPal Printful shipping error:",
          printfulResult
        );

        return Response.json(
          {
            error:
              printfulResult.detail ||
              printfulResult.title ||
              "Unable to verify shipping."
          },
          { status: 502 }
        );
      }

      const availableRates = (printfulResult.data ?? [])
        .map((rate) => ({
          method: rate.shipping,
          amount: Number(rate.rate),
          currency: String(rate.currency || "USD").toUpperCase(),
        }))
        .filter(
          (rate) =>
            typeof rate.method === "string" &&
            Number.isFinite(rate.amount) &&
            rate.amount >= 0 &&
            rate.currency === "USD"
        );

      selectedShippingMethod = clean(body.shippingMethod) || null;

const selectedRate = availableRates.find(
  (rate) => rate.method === selectedShippingMethod
);

      if (!selectedRate) {
        return Response.json(
          {
            error: "Your selected shipping method is no longer available. Please recalculate shipping."
          },
          { status: 409 }
        );
      }

      shippingCents = Math.round(selectedRate.amount * 100);
    }

    const totalCents = subtotalCents + shippingCents;

    if (
      subtotalCents <= 0 ||
      totalCents <= 0 ||
      !Number.isSafeInteger(totalCents)
    ) {
      return Response.json(
        { error: "The order total is invalid." },
        { status: 400 }
      );
    }

    // Authenticate with PayPal.
    
    const credentials = btoa(
      `${runtimeEnv.PAYPAL_CLIENT_ID}:${runtimeEnv.PAYPAL_CLIENT_SECRET}`
    );

    const authResponse = await fetch(
      `${baseUrl}/v1/oauth2/token`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${credentials}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: "grant_type=client_credentials",
      }
    );

    if (!authResponse.ok) {
      console.error(
        "PayPal authentication failed:",
        await authResponse.text()
      );

      return Response.json(
        { error: "Could not authenticate with PayPal." },
        { status: 502 }
      );
    }

    const authData =
      await authResponse.json() as PayPalAuthResponse;

    if (!authData.access_token) {
      return Response.json(
        { error: "PayPal authentication returned an invalid response." },
        { status: 502 }
      );
    }
// Save the verified cart as a pending Supabase order.
const dbItems = verifiedItems.map((item) => ({
  product_id: item.productId,
  variant_id: item.variantId,
  product_name: item.name,
  product_type: item.productType,
  quantity: item.quantity,
  unit_price: Number(money(item.unitPriceCents)),
  line_total: Number(money(item.lineTotalCents)),
  currency: "USD",
}));

const { data: pendingOrderRows, error: pendingOrderError } =
  await supabase.rpc("create_pending_store_order", {
    p_customer_email: recipient.email,
    p_subtotal: Number(money(subtotalCents)),
    p_shipping_amount: Number(money(shippingCents)),
    p_total: Number(money(totalCents)),
    p_currency: "USD",
    p_shipping_address: recipient,
    p_shipping_method: selectedShippingMethod,
    p_items: dbItems,
  });

const pendingOrder = pendingOrderRows?.[0];

if (
  pendingOrderError ||
  !pendingOrder?.created_order_id ||
  pendingOrder.created_order_number == null
) {
  console.error(
    "Pending Supabase order creation failed:",
    pendingOrderError
  );

  return Response.json(
    { error: "Could not save your order. Please try again." },
    { status: 500 }
  );
}

pendingOrderId = String(pendingOrder.created_order_id);

// Helper to remove an unfinished pending order.
const removePendingOrder = async () => {
  if (!pendingOrderId) return;

  const { error: deleteError } = await supabase
    .from("orders")
    .delete()
    .eq("id", pendingOrderId);

  if (deleteError) {
    console.error("Could not remove pending order:", deleteError);
  } else {
    pendingOrderId = null;
  }
};
    const origin = new URL(request.url).origin;

    const paypalItems = verifiedItems.map((item) => ({
      name: item.name.slice(0, 127),
      quantity: String(item.quantity),
      unit_amount: {
        currency_code: "USD",
        value: money(item.unitPriceCents),
      },
      category:
        item.productType === "physical"
          ? "PHYSICAL_GOODS"
          : "DIGITAL_GOODS",
    }));

    // Create the PayPal order using server-verified amounts.
    const orderResponse = await fetch(
      `${baseUrl}/v2/checkout/orders`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${authData.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          intent: "CAPTURE",
          payment_source: {
            paypal: {
              experience_context: {
                brand_name: "TahaRb",
                user_action: "PAY_NOW",
                return_url: `${origin}/payment/cart-success`,
                cancel_url: `${origin}/payment/cancel`,
              },
            },
          },
          purchase_units: [
            {
              description: "TahaRb Store Order",
              custom_id: pendingOrderId,
invoice_id: String(pendingOrder.created_order_number),
              amount: {
                currency_code: "USD",
                value: money(totalCents),
                breakdown: {
                  item_total: {
                    currency_code: "USD",
                    value: money(subtotalCents),
                  },
                  shipping: {
                    currency_code: "USD",
                    value: money(shippingCents),
                  },
                },
              },
              items: paypalItems,
            },
          ],
        }),
      }
    );

    const orderData =
      await orderResponse.json() as PayPalOrderResponse;

    if (!orderResponse.ok || !orderData.id) {
      console.error("PayPal cart order creation failed:", orderData);
await removePendingOrder();
      return Response.json(
        { error: "Could not create your PayPal order." },
        { status: 502 }
      );
    }

    const approvalUrl = orderData.links?.find(
      (link) =>
        link.rel === "payer-action" ||
        link.rel === "approve"
    )?.href;

    if (!approvalUrl) {
      console.error("PayPal approval URL missing:", orderData);
await removePendingOrder();
      return Response.json(
        { error: "PayPal did not provide an approval URL." },
        { status: 502 }
      );
    }
const { data: linkedOrder, error: linkError } = await supabase
  .from("orders")
  .update({ paypal_order_id: orderData.id })
  .eq("id", pendingOrderId)
  .eq("status", "pending")
  .select("id")
  .single();

if (linkError || !linkedOrder) {
  console.error("Could not link PayPal order to Supabase:", linkError);

  await removePendingOrder();

  return Response.json(
    { error: "Could not securely link your payment to your order." },
    { status: 500 }
  );
}

pendingOrderId = null;
    return Response.json({
      success: true,
      id: orderData.id,
      approvalUrl,
      orderNumber: String(pendingOrder.created_order_number),
      currency: "USD",
      subtotal: money(subtotalCents),
      shipping: money(shippingCents),
      total: money(totalCents),
    });

  } catch (error) {if (pendingOrderId) {
  try {
    const cleanupClient = getSupabaseAdmin();

    const { error: cleanupError } = await cleanupClient
      .from("orders")
      .delete()
      .eq("id", pendingOrderId);

    if (cleanupError) {
      console.error("Pending order cleanup failed:", cleanupError);
    }
  } catch (cleanupError) {
    console.error("Pending order cleanup error:", cleanupError);
  }
}
    console.error("PayPal cart order error:", error);

    return Response.json(
      { error: "Something went wrong creating your PayPal order." },
      { status: 500 }
    );
  }
};

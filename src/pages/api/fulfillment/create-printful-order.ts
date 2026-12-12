
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getSupabaseAdmin } from "../../../lib/server/supabase-admin";

type OrderRow = {
  id: string;
  order_number: number;
  status: string;
  currency: string;
  shipping_address: Record<string, unknown> | null;
  shipping_method: string | null;
  printful_order_id: string | null;
  printful_order_status: string | null;
};

type OrderItemRow = {
  product_id: string;
  product_name: string;
  product_type: string;
  quantity: number;
  variant_id: string | null;
};

type ProductRow = {
  id: string;
  fulfillment_provider: string | null;
};

type VariantRow = {
  id: string;
  printful_sync_variant_id: number | string | null;
};

type PrintfulOrder = {
  id?: number | string;
  status?: string;
  external_id?: string;
  created?: number;
};

type PrintfulResponse = {
  result?: PrintfulOrder | string;
  error?: {
    message?: string;
  };
};

const clean = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

const getPrintfulOrder = (
  response: PrintfulResponse
): PrintfulOrder | null => {
  if (
    response.result &&
    typeof response.result === "object"
  ) {
    return response.result;
  }

  return null;
};

const savePrintfulReference = async (
  supabase: ReturnType<typeof getSupabaseAdmin>,
  orderId: string,
  printfulOrder: PrintfulOrder
) => {
  if (printfulOrder.id === undefined) {
    throw new Error("Printful did not return an order ID.");
  }

  const createdAt =
    typeof printfulOrder.created === "number"
      ? new Date(printfulOrder.created * 1000).toISOString()
      : new Date().toISOString();

  const { error } = await supabase
    .from("orders")
    .update({
      printful_order_id: String(printfulOrder.id),
      printful_order_status: printfulOrder.status ?? "unknown",
      printful_created_at: createdAt,
    })
    .eq("id", orderId);

  if (error) {
    console.error("Unable to save Printful order reference:", error);
    throw new Error(
      "Printful created or found the order, but TahaRb could not save its reference. Retry safely using the same order."
    );
  }
};

export const POST: APIRoute = async ({ request }) => {
  try {
        const expectedSecret = (
      env as unknown as {
        FULFILLMENT_INTERNAL_SECRET?: string;
      }
    ).FULFILLMENT_INTERNAL_SECRET;

    const receivedSecret = request.headers.get(
      "x-fulfillment-secret"
    );

    if (
      !expectedSecret ||
      !receivedSecret ||
      receivedSecret !== expectedSecret
    ) {
      return Response.json(
        { error: "Unauthorized." },
        { status: 401 }
      );
    }
    const body = await request.json().catch(() => null) as {
      orderId?: unknown;
    } | null;

    const orderId = clean(body?.orderId);

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        orderId
      )
    ) {
      return Response.json(
        { error: "A valid order ID is required." },
        { status: 400 }
      );
    }

    const token = env.PRINTFUL_API_TOKEN;

    if (!token) {
      return Response.json(
        { error: "Printful API credentials are missing." },
        { status: 500 }
      );
    }

    const supabase = getSupabaseAdmin();

    // 1. Retrieve the TahaRb order.
    const { data: orderData, error: orderError } = await supabase
      .from("orders")
      .select(`
        id,
        order_number,
        status,
        currency,
        shipping_address,
        shipping_method,
        printful_order_id,
        printful_order_status
      `)
      .eq("id", orderId)
      .maybeSingle();

    if (orderError) {
      console.error("Order lookup error:", orderError);

      return Response.json(
        { error: "Unable to retrieve the order." },
        { status: 500 }
      );
    }

    const order = orderData as OrderRow | null;

    if (!order) {
      return Response.json(
        { error: "Order not found." },
        { status: 404 }
      );
    }

    if (order.status !== "paid") {
      return Response.json(
        { error: "Only paid orders can be sent to Printful." },
        { status: 409 }
      );
    }

    if (order.currency.toUpperCase() !== "USD") {
      return Response.json(
        { error: "Only USD orders are currently supported." },
        { status: 400 }
      );
    }

    // 2. Return immediately if this order is already linked.
    if (order.printful_order_id) {
      return Response.json({
        success: true,
        existing: true,
        printfulOrderId: order.printful_order_id,
        printfulStatus: order.printful_order_status,
      });
    }

    // 3. Validate the saved delivery address.
    const address = order.shipping_address ?? {};

    const countryCode = clean(address.country_code).toUpperCase();

    const recipient = {
      name: clean(address.name),
      address1: clean(address.address1),
      city: clean(address.city),
      zip: clean(address.zip),
      country_code: countryCode,
      ...(clean(address.address2)
        ? { address2: clean(address.address2) }
        : {}),
      ...(clean(address.email)
        ? { email: clean(address.email) }
        : {}),
      ...(clean(address.phone)
        ? { phone: clean(address.phone) }
        : {}),
      ...(
        ["US", "CA", "AU"].includes(countryCode)
          ? { state_code: clean(address.state_code).toUpperCase() }
          : {}
      ),
    };

    if (
      !recipient.name ||
      !recipient.address1 ||
      !recipient.city ||
      !recipient.zip ||
      !/^[A-Z]{2}$/.test(countryCode) ||
      (
        ["US", "CA", "AU"].includes(countryCode) &&
        !recipient.state_code
      )
    ) {
      return Response.json(
        { error: "The saved delivery address is incomplete." },
        { status: 400 }
      );
    }

    if (!order.shipping_method) {
      return Response.json(
        { error: "The order has no saved shipping method." },
        { status: 400 }
      );
    }

    // 4. Retrieve the purchased order items.
    const { data: itemData, error: itemsError } = await supabase
      .from("order_items")
      .select(`
        product_id,
        product_name,
        product_type,
        quantity,
        variant_id
      `)
      .eq("order_id", orderId);

    if (itemsError || !itemData?.length) {
      console.error("Order items lookup error:", itemsError);

      return Response.json(
        { error: "Unable to retrieve order items." },
        { status: 500 }
      );
    }

    const orderItems = itemData as OrderItemRow[];

    const productIds = [
      ...new Set(orderItems.map((item) => item.product_id))
    ];

    const variantIds = [
      ...new Set(
        orderItems
          .filter((item) => item.product_type === "physical")
          .map((item) => item.variant_id)
          .filter((id): id is string => Boolean(id))
      )
    ];

    // 5. Retrieve product fulfillment providers.
    const { data: productData, error: productsError } = await supabase
      .from("products")
      .select("id, fulfillment_provider")
      .in("id", productIds);

    if (productsError) {
      console.error("Product lookup error:", productsError);

      return Response.json(
        { error: "Unable to verify product fulfillment." },
        { status: 500 }
      );
    }

    const products = (productData ?? []) as ProductRow[];

    const productMap = new Map(
      products.map((product) => [product.id, product])
    );

    // 6. Retrieve Printful synced variant IDs.
    let variants: VariantRow[] = [];

    if (variantIds.length > 0) {
      const { data: variantData, error: variantsError } =
        await supabase
          .from("product_variants")
          .select("id, printful_sync_variant_id")
          .in("id", variantIds);

      if (variantsError) {
        console.error("Variant lookup error:", variantsError);

        return Response.json(
          { error: "Unable to retrieve product variants." },
          { status: 500 }
        );
      }

      variants = (variantData ?? []) as VariantRow[];
    }

    const variantMap = new Map(
      variants.map((variant) => [variant.id, variant])
    );

    // 7. Build the Printful order items.
    const printfulItems: {
      sync_variant_id: number;
      quantity: number;
    }[] = [];

    for (const item of orderItems) {
      if (item.product_type === "digital") {
        continue;
      }

      if (
        item.product_type !== "physical" ||
        productMap.get(item.product_id)?.fulfillment_provider !== "printful"
      ) {
        return Response.json(
          {
            error: `Unsupported fulfillment product: ${item.product_name}`,
          },
          { status: 400 }
        );
      }

      if (
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 100 ||
        !item.variant_id
      ) {
        return Response.json(
          { error: "An order item has an invalid quantity or variant." },
          { status: 400 }
        );
      }

      const variant = variantMap.get(item.variant_id);

      const syncVariantId = Number(
        variant?.printful_sync_variant_id
      );

      if (
        !Number.isSafeInteger(syncVariantId) ||
        syncVariantId <= 0
      ) {
        return Response.json(
          {
            error: `Missing Printful synced variant for ${item.product_name}.`,
          },
          { status: 400 }
        );
      }

      printfulItems.push({
        sync_variant_id: syncVariantId,
        quantity: item.quantity,
      });
    }

    if (printfulItems.length === 0) {
      return Response.json(
        { error: "This order contains no physical Printful products." },
        { status: 400 }
      );
    }

    // 8. Use a stable external ID for duplicate recovery.
    const externalId = `TAHAR-${order.order_number}`;

    if (externalId.length > 32) {
      return Response.json(
        { error: "The external order reference is too long." },
        { status: 400 }
      );
    }

    const headers = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };

    // 9. Check whether Printful already has this order.
    const existingResponse = await fetch(
      `https://api.printful.com/orders/@${encodeURIComponent(externalId)}`,
      { headers }
    );

    let printfulOrder: PrintfulOrder | null = null;

    if (existingResponse.ok) {
      const existingData =
        await existingResponse.json() as PrintfulResponse;

      printfulOrder = getPrintfulOrder(existingData);

      if (!printfulOrder?.id) {
        return Response.json(
          { error: "Printful returned an invalid existing order." },
          { status: 502 }
        );
      }
    } else if (existingResponse.status !== 404) {
      const errorData =
        await existingResponse.json().catch(() => ({})) as PrintfulResponse;

      console.error("Printful order lookup failed:", {
        status: existingResponse.status,
        message:
          typeof errorData.result === "string"
            ? errorData.result
            : errorData.error?.message,
      });

      return Response.json(
        { error: "Unable to check for an existing Printful order." },
        { status: 502 }
      );
    }

    // 10. Create the draft only if it does not already exist.
    if (!printfulOrder) {
      const createResponse = await fetch(
        "https://api.printful.com/orders",
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            external_id: externalId,
            shipping: order.shipping_method,
            recipient,
            items: printfulItems,
          }),
        }
      );

      const createData =
        await createResponse.json().catch(() => ({})) as PrintfulResponse;

      if (!createResponse.ok) {
        console.error("Printful order creation failed:", {
          status: createResponse.status,
          message:
            typeof createData.result === "string"
              ? createData.result
              : createData.error?.message,
        });

        return Response.json(
          {
            error:
              typeof createData.result === "string"
                ? createData.result
                : createData.error?.message ||
                  "Printful could not create the draft order.",
          },
          { status: 502 }
        );
      }

      printfulOrder = getPrintfulOrder(createData);
    }

    if (!printfulOrder?.id) {
      return Response.json(
        { error: "Printful did not return a valid order ID." },
        { status: 502 }
      );
    }

    // 11. Save the Printful reference in Supabase.
    await savePrintfulReference(
      supabase,
      order.id,
      printfulOrder
    );

    return Response.json({
      success: true,
      existing: false,
      printfulOrderId: String(printfulOrder.id),
      printfulStatus: printfulOrder.status ?? "unknown",
      externalId,
    });

  } catch (error) {
    console.error("Printful fulfillment error:", error);

    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to create the Printful draft.",
      },
      { status: 500 }
    );
  }
};


import { getSupabaseAdmin } from "../../../lib/server/supabase-admin";
export const prerender = false;

interface CartRequestItem {
  productId: string;
  variantId: string;
  quantity: number;
}

interface DatabaseVariant {
  id: string;
  size: string | null;
  color: string | null;
  price_override: number | string | null;
  is_active: boolean;
}

interface DatabaseProduct {
  id: string;
  name: string;
  slug: string;
  product_type: string;
  price: number | string;
  currency: string;
  status: string;
  fulfillment_provider: string | null;
  product_variants: DatabaseVariant[] | null;
}

export async function POST({ request }: { request: Request }) {
  try {
    let body: { items?: CartRequestItem[] };

    try {
      body = await request.json();
    } catch {
      return Response.json(
        { error: "Invalid request body." },
        { status: 400 },
      );
    }

    if (
      !Array.isArray(body.items) ||
      body.items.length === 0 ||
      body.items.length > 30
    ) {
      return Response.json(
        { error: "Your cart is empty or contains too many items." },
        { status: 400 },
      );
    }

    // Validate and combine duplicate cart entries.
    const cartMap = new Map<string, CartRequestItem>();

    for (const item of body.items) {
      if (
        !item ||
        typeof item.productId !== "string" ||
        typeof item.variantId !== "string" ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 10
      ) {
        return Response.json(
          { error: "Invalid product or quantity." },
          { status: 400 },
        );
      }

      const key = `${item.productId}:${item.variantId}`;
      const existing = cartMap.get(key);

      if (existing) {
        existing.quantity += item.quantity;

        if (existing.quantity > 10) {
          return Response.json(
            { error: "Maximum quantity per variant is 10." },
            { status: 400 },
          );
        }
      } else {
        cartMap.set(key, { ...item });
      }
    }

    const cart = Array.from(cartMap.values());
    const productIds = [...new Set(cart.map(item => item.productId))];

    const supabase = getSupabaseAdmin();

    // Retrieve authoritative product and variant data.
    const { data, error } = await supabase
      .from("products")
      .select(`
        id,
        name,
        slug,
        product_type,
        price,
        currency,
        status,
        fulfillment_provider,
        product_variants (
          id,
          size,
          color,
          price_override,
          is_active
        )
      `)
      .in("id", productIds)
      .eq("status", "active");

    if (error) {
      console.error("Cart validation database error:", error);

      return Response.json(
        { error: "Could not verify your cart." },
        { status: 502 },
      );
    }

    const products = (data ?? []) as unknown as DatabaseProduct[];

    const validatedItems = [];
    let subtotalCents = 0;

    for (const cartItem of cart) {
      const product = products.find(
        item => item.id === cartItem.productId,
      );

      if (!product) {
        return Response.json(
          { error: "A product in your cart is no longer available." },
          { status: 400 },
        );
      }

      const variant = product.product_variants?.find(
        item =>
          item.id === cartItem.variantId &&
          item.is_active,
      );

      if (!variant) {
        return Response.json(
          { error: `${product.name} has an unavailable variant.` },
          { status: 400 },
        );
      }

      const rawPrice = variant.price_override ?? product.price;
      const unitPrice = Number(rawPrice);

      if (
        !Number.isFinite(unitPrice) ||
        unitPrice < 0 ||
        product.currency?.toUpperCase() !== "USD"
      ) {
        return Response.json(
          { error: "A product has an invalid price or currency." },
          { status: 400 },
        );
      }

      const unitPriceCents = Math.round(unitPrice * 100);
      const lineTotalCents = unitPriceCents * cartItem.quantity;

      subtotalCents += lineTotalCents;

      validatedItems.push({
        productId: product.id,
        variantId: variant.id,
        name: product.name,
        slug: product.slug,
        size: variant.size,
        color: variant.color,
        quantity: cartItem.quantity,
        unitPrice: unitPriceCents / 100,
        lineTotal: lineTotalCents / 100,
        productType: product.product_type,
        fulfillmentProvider: product.fulfillment_provider,
      });
    }

    return Response.json({
      success: true,
      currency: "USD",
      items: validatedItems,
      subtotal: subtotalCents / 100,
      itemCount: validatedItems.reduce(
        (total, item) => total + item.quantity,
        0,
      ),
    });

  } catch (error) {
    console.error("Cart validation error:", error);

    return Response.json(
      { error: "Something went wrong validating your cart." },
      { status: 500 },
    );
  }
}


import type { APIRoute } from "astro";
import { getSupabaseAdmin } from "../../lib/server/supabase-admin";

export const prerender = false;

export const GET: APIRoute = async () => {
  try {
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
      .eq("status", "active")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Products API error:", error.message);

      return Response.json(
        { success: false, error: "Could not retrieve products." },
        { status: 500 }
      );
    }

    const products = (data ?? []).map((product) => ({
      ...product,
      product_variants: (product.product_variants ?? [])
        .filter(
          (variant) =>
            variant.is_active &&
            (
              product.product_type !== "physical" ||
              (
                product.fulfillment_provider !== "printful" ||
                variant.printful_catalog_variant_id !== null
              )
            )
        )
        .map((variant) => ({
          ...variant,
          price: variant.price_override ?? product.price,
        })),
    }));

    return Response.json({
      success: true,
      count: products.length,
      products,
    });

  } catch (error) {
    console.error("Products API unexpected error:", error);

    return Response.json(
      { success: false, error: "Something went wrong." },
      { status: 500 }
    );
  }
};

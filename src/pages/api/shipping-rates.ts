
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getSupabaseAdmin } from "../../lib/server/supabase-admin";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  try {
    const token = (env as unknown as {
  PRINTFUL_API_TOKEN: string;
}).PRINTFUL_API_TOKEN;

    if (!token) {
      return Response.json(
        { error: "Printful API token is missing" },
        { status: 500 }
      );
    }

    const body = await request.json();

    const {
      recipient,
      items,
    } = body as {
      recipient?: {
        city?: string;
        state_code?: string;
        country_code?: string;
        zip?: string;
        address1?: string;
        address2?: string;
      };
      items?: {
        variant_id: string;
        quantity: number;
      }[];
    };

    if (
      !recipient?.city ||
      !recipient?.country_code ||
      !recipient?.zip ||
      !Array.isArray(items) ||
      items.length === 0 ||
      items.length > 10
    ) {
      return Response.json(
        { error: "Invalid destination or items" },
        { status: 400 }
      );
    }

    if (
      !/^[A-Z]{2}$/.test(recipient.country_code) ||
      !/^[0-9A-Za-z -]{2,12}$/.test(recipient.zip)
    ) {
      return Response.json(
        { error: "Invalid country or postal code" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();

    const printfulItems = [];

    for (const item of items) {
      if (
        typeof item.variant_id !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.variant_id) ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 10
      ) {
        return Response.json(
          { error: "Invalid variant or quantity" },
          { status: 400 }
        );
      }

      const { data: variant, error: variantError } =
        await supabase
          .from("product_variants")
          .select(`
            id,
            is_active,
            printful_catalog_variant_id,
            product:products!inner (
              id,
              product_type,
              status,
              fulfillment_provider
            )
          `)
          .eq("id", item.variant_id)
          .eq("is_active", true)
          .single();

      if (variantError || !variant) {
        return Response.json(
          { error: "Product variant not found or inactive" },
          { status: 404 }
        );
      }

      const product = Array.isArray(variant.product)
        ? variant.product[0]
        : variant.product;

      if (
        !product ||
        product.product_type !== "physical" ||
        product.status !== "active" ||
        product.fulfillment_provider !== "printful" ||
        !variant.printful_catalog_variant_id
      ) {
        return Response.json(
          { error: "Product is not available for Printful shipping" },
          { status: 400 }
        );
      }

      printfulItems.push({
        variant_id: Number(variant.printful_catalog_variant_id),
        quantity: item.quantity,
      });
    }

    const printfulResponse = await fetch(
      "https://api.printful.com/shipping/rates",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          recipient,
          items: printfulItems,
          currency: "USD",
          locale: "en_US",
        }),
      }
    );

    const printfulData = (await printfulResponse.json()) as {
  result?: unknown;
};

    if (!printfulResponse.ok) {
      return Response.json(
        {
          error: "Printful could not calculate shipping",
          details: printfulData,
        },
        { status: printfulResponse.status }
      );
    }

    return Response.json({
      success: true,
      rates: printfulData.result,
    });

  } catch (error) {
    console.error("Shipping calculation error:", error);

    return Response.json(
      { error: "Shipping calculation failed" },
      { status: 500 }
    );
  }
};

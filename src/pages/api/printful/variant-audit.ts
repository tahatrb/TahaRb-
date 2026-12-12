import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";

type PrintfulVariant = {
  id?: number;
  variant_id?: number;
  name?: string;
  size?: string;
  color?: string;
  synced?: boolean;
  availability_status?: string;
  is_ignored?: boolean;
};

type PrintfulResponse = {
  result?: {
    sync_product?: {
      id?: number;
      name?: string;
      variants?: number;
      synced?: number;
    };
    sync_variants?: PrintfulVariant[];
  };
  error?: {
    message?: string;
  };
};

export const GET: APIRoute = async () => {
  // Keep this diagnostic endpoint local-only.
  if (!import.meta.env.DEV) {
    return new Response("Not found", { status: 404 });
  }

  try {
    const token = env.PRINTFUL_API_TOKEN;

    if (!token) {
      return Response.json(
        { error: "PRINTFUL_API_TOKEN is missing from local environment." },
        { status: 500 }
      );
    }

    const response = await fetch(
      "https://api.printful.com/store/products/494433600",
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const data = await response.json() as PrintfulResponse;

    if (!response.ok) {
      return Response.json(
        {
          error: data.error?.message || "Printful API request failed.",
          printfulStatus: response.status,
        },
        { status: 502 }
      );
    }

    const product = data.result?.sync_product;
    const variants = data.result?.sync_variants ?? [];

    return Response.json({
      success: true,
      product: {
        id: product?.id,
        name: product?.name,
        totalVariants: product?.variants,
        syncedVariants: product?.synced,
      },
      variants: variants.map((variant) => ({
        syncVariantId: variant.id,
        catalogVariantId: variant.variant_id,
        name: variant.name,
        size: variant.size,
        color: variant.color,
        synced: variant.synced,
        availability: variant.availability_status,
        ignored: variant.is_ignored,
      })),
    });

  } catch (error) {
    console.error("Printful variant audit error:", error);

    return Response.json(
      { error: "Unable to retrieve Printful variants." },
      { status: 500 }
    );
  }
};
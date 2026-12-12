
import type { APIRoute } from "astro";
import { getSupabaseAdmin } from "../lib/server/supabase-admin";

export const prerender = false;

export const GET: APIRoute = async () => {
  const baseUrl = "https://taharb.com";

  try {
    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase
      .from("products")
      .select("slug")
      .eq("status", "active");

    if (error) {
      console.error("Sitemap product query failed:", error.message);
      return new Response("Could not generate sitemap.", { status: 500 });
    }

    const urls = [
      `${baseUrl}/`,
      `${baseUrl}/shop/`,
      `${baseUrl}/products/`,
      ...(data ?? [])
        .filter((product) => product.slug)
        .map((product) => `${baseUrl}/shop/${encodeURIComponent(product.slug)}/`),
    ];

    const uniqueUrls = [...new Set(urls)];

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${uniqueUrls.map((url) => `  <url><loc>${url}</loc></url>`).join("\n")}
</urlset>`;

    return new Response(xml, {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      },
    });
  } catch (error) {
    console.error("Sitemap generation failed:", error);

    return new Response("Could not generate sitemap.", { status: 500 });
  }
};

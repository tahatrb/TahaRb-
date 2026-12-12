
import { createServerClient } from "@supabase/ssr";
import type { AstroCookies } from "astro";

export function createSupabaseServerClient(
  url: string,
  key: string,
  cookies: AstroCookies,
  request: Request
) {
  return createServerClient(url, key, {
    cookies: {
      getAll() {
        const cookieHeader = request.headers.get("cookie") || "";

        return cookieHeader
          .split(";")
          .filter(Boolean)
          .map((cookie) => {
            const separator = cookie.indexOf("=");

            return {
              name: cookie.slice(0, separator).trim(),
              value: decodeURIComponent(
                cookie.slice(separator + 1).trim()
              ),
            };
          });
      },

      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          cookies.set(name, value, options);
        });
      },
    },
  });
}

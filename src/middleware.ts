
import { defineMiddleware } from "astro:middleware";
import { env } from "cloudflare:workers";
import { createSupabaseServerClient } from "./lib/supabase-server";

interface RuntimeEnv {
  PUBLIC_SUPABASE_URL?: string;
  PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
}

const PRIVATE_PATHS = [
  "/api",
  "/admin",
  "/cart",
  "/checkout",
  "/payment",
  "/dashboard",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/account",
  "/profile",
  "/orders",
  "/auth",
];

const STATIC_PATHS = [
  "/_astro/",
  "/images/",
];

function isPathExcluded(pathname: string): boolean {
  return PRIVATE_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );
}

function isStaticAsset(pathname: string): boolean {
  return (
    STATIC_PATHS.some((path) => pathname.startsWith(path)) ||
    pathname === "/favicon.svg" ||
    pathname === "/robots.txt"
  );
}

function setCacheControl(
  response: Response,
  value: string
): Response {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", value);

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function applyCachePolicy(
  request: Request,
  pathname: string,
  response: Response
): Response {
  if (isStaticAsset(pathname)) {
    return response;
  }

    if (
    isPathExcluded(pathname) ||
    !["GET", "HEAD"].includes(request.method) ||
    response.status !== 200 ||
    request.headers.has("Cookie") ||
    request.headers.has("Authorization") ||
    response.headers.has("Set-Cookie")
  ) {
    return setCacheControl(response, "private, no-store, max-age=0");
  }

  const contentType = response.headers.get("Content-Type")?.toLowerCase() ?? "";

  const isPublicContent =
    contentType.includes("text/html") ||
    contentType.includes("application/xml") ||
    contentType.includes("text/xml");

  if (!isPublicContent) {
    return setCacheControl(response, "private, no-store, max-age=0");
  }

  const existingCacheControl =
    response.headers.get("Cache-Control") ?? "";

  if (/\b(private|no-store|no-cache)\b/i.test(existingCacheControl)) {
    return response;
  }

  const headers = new Headers(response.headers);

headers.set("Cache-Control", "public, max-age=0");
headers.set(
  "Cloudflare-CDN-Cache-Control",
  "public, max-age=300, stale-while-revalidate=60"
);

return new Response(response.body, {
  status: response.status,
  statusText: response.statusText,
  headers,
});
}

export const onRequest = defineMiddleware(async (context, next) => {
  const pathname = context.url.pathname;

  // Protect administrator routes, except the public login page.
  const isAdminRoute =
    pathname === "/admin" || pathname.startsWith("/admin/");

  if (isAdminRoute && pathname !== "/admin/login") {
    const runtimeEnv = env as unknown as RuntimeEnv;

    const supabaseUrl =
      runtimeEnv.PUBLIC_SUPABASE_URL ||
      import.meta.env.PUBLIC_SUPABASE_URL;

    const supabaseKey =
      runtimeEnv.PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    if (!supabaseUrl || !supabaseKey) {
      console.error("Supabase public configuration is missing.");

      return setCacheControl(
        new Response("Supabase configuration is missing.", {
          status: 500,
        }),
        "private, no-store, max-age=0"
      );
    }

    const supabase = createSupabaseServerClient(
      supabaseUrl,
      supabaseKey,
      context.cookies,
      context.request
    );

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return setCacheControl(
        context.redirect("/admin/login"),
        "private, no-store, max-age=0"
      );
    }

    const { data: userRole, error: roleError } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle();

    if (roleError) {
      console.error("Admin role verification failed:", roleError);

      return setCacheControl(
        new Response(
          "Unable to verify administrator permissions.",
          { status: 500 }
        ),
        "private, no-store, max-age=0"
      );
    }

    if (userRole?.role !== "admin") {
      return setCacheControl(
        new Response(
          "Access denied. Administrator permission required.",
          { status: 403 }
        ),
        "private, no-store, max-age=0"
      );
    }
  }

  const response = await next();

  return applyCachePolicy(context.request, pathname, response);
});

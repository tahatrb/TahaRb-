

/// <reference types="astro/client" />

declare namespace Cloudflare {
  interface Env {
    SUPABASE_URL: string;
    SUPABASE_SECRET_KEY: string;
    PRINTFUL_API_TOKEN: string;
  }
}

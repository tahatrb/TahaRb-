
import { createClient } from "@supabase/supabase-js";
import { env } from "cloudflare:workers";

export function getSupabaseAdmin() {
  const url = env.SUPABASE_URL;
  const secretKey = env.SUPABASE_SECRET_KEY;

  if (!url || !secretKey) {
    throw new Error("Supabase server credentials are missing.");
  }

  return createClient(url, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

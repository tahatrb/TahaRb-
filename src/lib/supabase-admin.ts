
import { createClient } from "@supabase/supabase-js";

export function createSupabaseAdminClient(
  url: string,
  secretKey: string
) {
  if (!url || !secretKey) {
    throw new Error("Supabase server credentials are missing.");
  }

  return createClient(url, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

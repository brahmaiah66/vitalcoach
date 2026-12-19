import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function createServerClient(key: string | undefined): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const apiKey = key?.trim();

  if (!url || !apiKey) {
    return null;
  }

  return createClient(url, apiKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * Server-side Supabase client with Service Role privileges for trusted API routes.
 */
export function getSupabaseAdminClient(): SupabaseClient | null {
  return createServerClient(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

/**
 * Server-side Supabase client for read queries (prefers Service Role, falls back to Anon key).
 */
export function getSupabaseServerReadClient(): SupabaseClient | null {
  return createServerClient(
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

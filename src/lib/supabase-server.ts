import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type ListingSessionRow = {
  id: string;
  created_at: string;
};

export type ListingRunRow = {
  id: string;
  session_id: string;
  image_url: string;
  uploadthing_key: string | null;
  ai_provider: string;
  ai_model: string | null;
  listing_json: Record<string, unknown>;
  edited_json: Record<string, unknown> | null;
  created_at: string;
};

export type CreditBalanceRow = {
  session_id: string;
  balance: number;
  updated_at: string;
};

let cached: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
  );
}

export function getSupabaseAdmin(): SupabaseClient {
  if (cached) return cached;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !key) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.",
    );
  }

  cached = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cached;
}

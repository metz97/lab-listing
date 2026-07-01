import { randomUUID } from "crypto";

import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import {
  getSupabaseAdmin,
  isSupabaseConfigured,
} from "@/lib/supabase-server";

export const LISTING_SESSION_COOKIE = "listing_session";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidListingSessionId(value: string): boolean {
  return UUID_RE.test(value);
}

export async function getListingSessionIdFromCookie(): Promise<string | null> {
  const cookieStore = await cookies();
  const value = cookieStore.get(LISTING_SESSION_COOKIE)?.value?.trim();
  if (!value || !isValidListingSessionId(value)) return null;
  return value;
}

async function ensureSessionRow(sessionId: string): Promise<void> {
  if (!isSupabaseConfigured()) return;

  const supabase = getSupabaseAdmin();
  const { data: existing } = await supabase
    .from("listing_sessions")
    .select("id")
    .eq("id", sessionId)
    .maybeSingle();

  if (existing) return;

  const { error } = await supabase
    .from("listing_sessions")
    .insert({ id: sessionId });

  if (error && error.code !== "23505") {
    throw new Error(`Failed to create listing session: ${error.message}`);
  }
}

export type ListingSessionResult = {
  sessionId: string;
  setCookie: boolean;
};

/** Resolve anonymous session id; set cookie on the response when setCookie is true. */
export async function resolveListingSession(): Promise<ListingSessionResult> {
  const existing = await getListingSessionIdFromCookie();
  if (existing) {
    await ensureSessionRow(existing);
    return { sessionId: existing, setCookie: false };
  }

  const sessionId = randomUUID();
  await ensureSessionRow(sessionId);
  return { sessionId, setCookie: true };
}

export function applyListingSessionCookie(
  res: NextResponse,
  sessionId: string,
): void {
  res.cookies.set(LISTING_SESSION_COOKIE, sessionId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
  });
}

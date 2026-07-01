import { NextResponse } from "next/server";

import { grantListingCreditsFromCheckout } from "@/lib/grant-listing-credits-from-checkout";
import {
  applyListingSessionCookie,
  getListingSessionIdFromCookie,
} from "@/lib/listing-session";
import { getStripe } from "@/lib/stripe-server";
import { isListingCreditsConfigured } from "@/lib/listing-credits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<NextResponse> {
  if (!isListingCreditsConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        error: "Redis is not configured for listing credits.",
        code: "not_configured",
      },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON body", code: "bad_request" },
      { status: 400 },
    );
  }

  const checkoutSessionId =
    typeof body === "object" &&
    body !== null &&
    typeof (body as Record<string, unknown>).checkoutSessionId === "string"
      ? (body as Record<string, string>).checkoutSessionId.trim()
      : "";

  if (!checkoutSessionId.startsWith("cs_")) {
    return NextResponse.json(
      {
        ok: false,
        error: "Missing or invalid checkoutSessionId (must start with cs_).",
        code: "bad_request",
      },
      { status: 400 },
    );
  }

  try {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(checkoutSessionId);
    const cookieSessionId = await getListingSessionIdFromCookie();

    const result = await grantListingCreditsFromCheckout(session);

    const res = NextResponse.json({
      ok: true,
      creditsRemaining: result.creditsRemaining,
      creditsAdded: result.creditsAdded,
      alreadyGranted: result.alreadyGranted,
      listingSessionId: result.listingSessionId,
      cookieMatched: cookieSessionId === result.listingSessionId,
    });

    applyListingSessionCookie(res, result.listingSessionId);

    return res;
  } catch (e) {
    const message = e instanceof Error ? e.message : "Verification failed";
    return NextResponse.json(
      { ok: false, error: message, code: "verify_failed" },
      { status: 400 },
    );
  }
}

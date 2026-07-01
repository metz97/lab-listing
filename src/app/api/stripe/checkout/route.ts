import { NextResponse } from "next/server";

import { checkListingCheckoutDailyLimit } from "@/lib/listing-daily-limits";
import { getCreditBalance, getCreditsPerPack } from "@/lib/listing-credits";
import {
  applyListingSessionCookie,
  resolveListingSession,
} from "@/lib/listing-session";
import { getStripe } from "@/lib/stripe-server";
import { isListingCreditsConfigured } from "@/lib/listing-credits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(): Promise<NextResponse> {
  if (!isListingCreditsConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Redis is required for credits. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.",
        code: "not_configured",
      },
      { status: 503 },
    );
  }

  const priceId = process.env.STRIPE_PRICE_ID_CREDITS?.trim();
  if (!priceId) {
    return NextResponse.json(
      {
        ok: false,
        error: "STRIPE_PRICE_ID_CREDITS is not configured.",
        code: "not_configured",
      },
      { status: 503 },
    );
  }

  if (priceId.startsWith("prod_")) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'STRIPE_PRICE_ID_CREDITS must be a Price id (starts with "price_"), not a Product id (prod_). In Stripe Dashboard → Products → open your product → copy a Price id under Pricing.',
        code: "invalid_price_id",
      },
      { status: 400 },
    );
  }

  if (!priceId.startsWith("price_")) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'STRIPE_PRICE_ID_CREDITS should start with "price_" (test-mode price from Stripe Dashboard).',
        code: "invalid_price_id",
      },
      { status: 400 },
    );
  }

  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000";

  const { sessionId, setCookie } = await resolveListingSession();

  const balance = await getCreditBalance(sessionId);
  if (balance > 0) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "You already have a credit to use. Generate your listing first before buying again.",
        code: "credits_available",
      },
      { status: 400 },
    );
  }

  const dailyCheckout = await checkListingCheckoutDailyLimit(sessionId);
  if (!dailyCheckout.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Daily checkout limit reached (1 Stripe purchase per day). Try again in ${dailyCheckout.retryAfterSeconds} seconds.`,
        code: "daily_checkout_limited",
      },
      {
        status: 429,
        headers: { "Retry-After": String(dailyCheckout.retryAfterSeconds) },
      },
    );
  }

  const credits = getCreditsPerPack();

  let stripe;
  try {
    stripe = getStripe();
  } catch (e) {
    const message = e instanceof Error ? e.message : "Stripe not configured";
    return NextResponse.json(
      { ok: false, error: message, code: "not_configured" },
      { status: 503 },
    );
  }

  try {
    const checkoutSession = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${siteUrl}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${siteUrl}/?checkout=cancel`,
      client_reference_id: sessionId,
      metadata: {
        session_id: sessionId,
        credits: String(credits),
      },
    });

    if (!checkoutSession.url) {
      return NextResponse.json(
        { ok: false, error: "Stripe did not return a checkout URL.", code: "stripe_error" },
        { status: 502 },
      );
    }

    const res = NextResponse.json({
      ok: true,
      url: checkoutSession.url,
    });

    if (setCookie) {
      applyListingSessionCookie(res, sessionId);
    }

    return res;
  } catch (e) {
    const message = e instanceof Error ? e.message : "Checkout failed";
    return NextResponse.json(
      { ok: false, error: message, code: "stripe_error" },
      { status: 502 },
    );
  }
}

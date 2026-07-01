import { NextResponse } from "next/server";
import type Stripe from "stripe";

import { grantListingCreditsFromCheckout } from "@/lib/grant-listing-credits-from-checkout";
import { recordStripeEvent } from "@/lib/listing-credits";
import { getStripe } from "@/lib/stripe-server";
import { isListingCreditsConfigured } from "@/lib/listing-credits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<NextResponse> {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    return NextResponse.json(
      { error: "STRIPE_WEBHOOK_SECRET is not configured" },
      { status: 503 },
    );
  }

  if (!isListingCreditsConfigured()) {
    return NextResponse.json(
      { error: "Redis is not configured for listing credits" },
      { status: 503 },
    );
  }

  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing stripe-signature" }, { status: 400 });
  }

  const rawBody = await req.text();
  let event: Stripe.Event;

  try {
    event = getStripe().webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Invalid signature";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const isNew = await recordStripeEvent(event.id);
  if (!isNew) {
    return NextResponse.json({ received: true, duplicate: true });
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    try {
      await grantListingCreditsFromCheckout(session);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Grant failed";
      return NextResponse.json({ error: message }, { status: 400 });
    }
  }

  return NextResponse.json({ received: true });
}

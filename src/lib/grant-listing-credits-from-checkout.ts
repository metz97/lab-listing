import type Stripe from "stripe";

import {
  addCredits,
  getCreditBalance,
  getCreditsPerPack,
  isListingCreditsConfigured,
  recordStripeEvent,
} from "@/lib/listing-credits";
import { isValidListingSessionId } from "@/lib/listing-session";

function isCheckoutPaid(session: Stripe.Checkout.Session): boolean {
  if (session.status === "complete") return true;
  return session.payment_status === "paid";
}

export type GrantCheckoutCreditsResult = {
  listingSessionId: string;
  creditsAdded: number;
  creditsRemaining: number;
  alreadyGranted: boolean;
};

/** Idempotent credit grant from a completed Stripe Checkout session (no user accounts). */
export async function grantListingCreditsFromCheckout(
  session: Stripe.Checkout.Session,
): Promise<GrantCheckoutCreditsResult> {
  if (!isListingCreditsConfigured()) {
    throw new Error(
      "Redis is not configured. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.",
    );
  }

  if (!isCheckoutPaid(session)) {
    throw new Error("Checkout is not completed yet");
  }

  const listingSessionId =
    session.metadata?.session_id?.trim() ||
    session.client_reference_id?.trim() ||
    "";

  if (!isValidListingSessionId(listingSessionId)) {
    throw new Error("Checkout session is missing a valid listing session id");
  }

  const creditsRaw = session.metadata?.credits;
  const credits = creditsRaw
    ? Number.parseInt(creditsRaw, 10)
    : getCreditsPerPack();

  if (!Number.isFinite(credits) || credits <= 0) {
    throw new Error("Invalid credits amount on checkout session");
  }

  const idempotencyKey = `checkout_${session.id}`;
  const isNew = await recordStripeEvent(idempotencyKey);

  if (!isNew) {
    const creditsRemaining = await getCreditBalance(listingSessionId);
    return {
      listingSessionId,
      creditsAdded: 0,
      creditsRemaining,
      alreadyGranted: true,
    };
  }

  const creditsRemaining = await addCredits(listingSessionId, credits);
  return {
    listingSessionId,
    creditsAdded: credits,
    creditsRemaining,
    alreadyGranted: false,
  };
}

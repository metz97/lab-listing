import Stripe from "stripe";

export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) {
    throw new Error("STRIPE_SECRET_KEY is not configured");
  }
  return new Stripe(key);
}

export function isStripeCheckoutConfigured(): boolean {
  const priceId = process.env.STRIPE_PRICE_ID_CREDITS?.trim();
  return Boolean(
    process.env.STRIPE_SECRET_KEY?.trim() &&
      priceId &&
      priceId.startsWith("price_"),
  );
}

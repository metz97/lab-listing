import { getRedis, isRedisConfigured } from "@/lib/redis";

const CREDITS_KEY_PREFIX = "porto:listing:credits:";
const STRIPE_EVENT_KEY_PREFIX = "porto:listing:stripe:event:";

function creditsKey(sessionId: string): string {
  return `${CREDITS_KEY_PREFIX}${sessionId}`;
}

export function isListingCreditsConfigured(): boolean {
  return isRedisConfigured();
}

export function getCreditsPerPack(): number {
  const raw = process.env.STRIPE_CREDITS_PER_PACK?.trim();
  if (!raw) return 1;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/** Paid credits in Redis; missing key = 0. */
export async function getCreditBalance(sessionId: string): Promise<number> {
  if (!isRedisConfigured()) return 0;

  const value = await getRedis().get<number>(creditsKey(sessionId));
  if (value === null || value === undefined) return 0;
  const n = typeof value === "number" ? value : Number.parseInt(String(value), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export async function addCredits(
  sessionId: string,
  amount: number,
): Promise<number> {
  if (!isRedisConfigured()) {
    throw new Error("Redis is not configured for listing credits");
  }
  if (amount <= 0) return getCreditBalance(sessionId);

  const next = await getRedis().incrby(creditsKey(sessionId), amount);
  return typeof next === "number" ? next : Number.parseInt(String(next), 10);
}

/** Atomically consume one credit. Returns false when balance is 0. */
export async function tryConsumeCredit(sessionId: string): Promise<boolean> {
  if (!isRedisConfigured()) return false;

  const result = await getRedis().eval(
    `local key = KEYS[1]
local current = tonumber(redis.call("GET", key) or "0")
if current <= 0 then return 0 end
redis.call("DECR", key)
return 1`,
    [creditsKey(sessionId)],
    [],
  );

  return Number(result) === 1;
}

/** Idempotent Stripe grant / webhook dedupe (stored in Redis). */
export async function recordStripeEvent(eventId: string): Promise<boolean> {
  if (!isRedisConfigured()) return false;

  const created = await getRedis().set(`${STRIPE_EVENT_KEY_PREFIX}${eventId}`, "1", {
    nx: true,
  });

  return created === "OK";
}

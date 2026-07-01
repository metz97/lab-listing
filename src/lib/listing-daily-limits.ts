import {
  checkRateLimit,
  isRateLimitConfigured,
  peekRateLimit,
  type RateLimitResult,
} from "@/lib/rate-limit";

function readEnvInt(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function readListingDailyLimitConfig() {
  return {
    limit: readEnvInt("LISTING_DAILY_LIMIT_MAX", 1),
    windowMs: readEnvInt("LISTING_DAILY_WINDOW_MS", 86_400_000),
  };
}

const listingDailyOptions = () => {
  const { limit, windowMs } = readListingDailyLimitConfig();
  return {
    limit,
    windowMs,
    prefix: "porto:listing:daily",
    limitEnv: "LISTING_DAILY_LIMIT_MAX",
    windowEnv: "LISTING_DAILY_WINDOW_MS",
  };
};

export async function checkListingGenerationDailyLimit(
  sessionId: string,
): Promise<RateLimitResult> {
  return checkRateLimit(`generate:${sessionId}`, listingDailyOptions());
}

export async function checkListingCheckoutDailyLimit(
  sessionId: string,
): Promise<RateLimitResult> {
  return checkRateLimit(`checkout:${sessionId}`, listingDailyOptions());
}

export async function getListingDailyLimitStatus(sessionId: string | null): Promise<{
  dailyLimit: number;
  windowMs: number;
  canGenerateToday: boolean;
  canCheckoutToday: boolean;
  generateRetryAfterSeconds: number | null;
  checkoutRetryAfterSeconds: number | null;
}> {
  const { limit, windowMs } = readListingDailyLimitConfig();
  const opts = listingDailyOptions();

  if (!sessionId || !isRateLimitConfigured()) {
    return {
      dailyLimit: limit,
      windowMs,
      canGenerateToday: true,
      canCheckoutToday: true,
      generateRetryAfterSeconds: null,
      checkoutRetryAfterSeconds: null,
    };
  }

  const [genPeek, checkoutPeek] = await Promise.all([
    peekRateLimit(`generate:${sessionId}`, opts),
    peekRateLimit(`checkout:${sessionId}`, opts),
  ]);

  const genRetry =
    genPeek.remaining > 0
      ? null
      : Math.max(1, Math.ceil((genPeek.reset - Date.now()) / 1000));
  const checkoutRetry =
    checkoutPeek.remaining > 0
      ? null
      : Math.max(1, Math.ceil((checkoutPeek.reset - Date.now()) / 1000));

  return {
    dailyLimit: limit,
    windowMs,
    canGenerateToday: genPeek.remaining > 0,
    canCheckoutToday: checkoutPeek.remaining > 0,
    generateRetryAfterSeconds: genRetry,
    checkoutRetryAfterSeconds: checkoutRetry,
  };
}

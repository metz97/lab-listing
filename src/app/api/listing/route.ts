import { NextResponse } from "next/server";
import { ZodError } from "zod";

import {
  getListingDemoImageUrl,
  isAllowedListingImageUrl,
} from "@/lib/listing-image-url";
import {
  addCredits,
  getCreditBalance,
  getCreditsPerPack,
  isListingCreditsConfigured,
  tryConsumeCredit,
} from "@/lib/listing-credits";
import { isStripeCheckoutConfigured } from "@/lib/stripe-server";
import {
  generateListingDraft,
  isListingLlmConfigured,
} from "@/lib/listing-llm";
import {
  applyListingSessionCookie,
  getListingSessionIdFromCookie,
  resolveListingSession,
} from "@/lib/listing-session";
import type { ListingDraft } from "@/lib/listing-schema";
import {
  checkListingGenerationDailyLimit,
  getListingDailyLimitStatus,
} from "@/lib/listing-daily-limits";
import { formatCreditsStatusMessage } from "@/lib/listing-credits-status";
import {
  deleteListingUpload,
  getUploadRetentionHours,
  isDemoListingImage,
} from "@/lib/listing-upload-lifecycle";
import { isRedisConfigured } from "@/lib/redis";
import {
  getSupabaseAdmin,
  isSupabaseConfigured,
} from "@/lib/supabase-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TIMEOUT_MS = 55_000;

type OkBody = {
  ok: true;
  data: ListingDraft;
  runId: string | null;
  provider: string;
  model: string;
  creditsRemaining: number;
};

type ErrBody = {
  ok: false;
  error: string;
  code?: string;
};

export async function GET(): Promise<NextResponse> {
  const sessionId = await getListingSessionIdFromCookie();
  let creditsRemaining = 0;
  if (sessionId) {
    try {
      creditsRemaining = await getCreditBalance(sessionId);
    } catch {
      creditsRemaining = 0;
    }
  }

  const daily = await getListingDailyLimitStatus(sessionId);

  return NextResponse.json({
    configured: isListingLlmConfigured(),
    uploadthingConfigured: Boolean(process.env.UPLOADTHING_TOKEN?.trim()),
    supabaseConfigured: isSupabaseConfigured(),
    provider: "gemini",
    freeGenerations: 0,
    creditsRemaining,
    creditsPerPack: getCreditsPerPack(),
    stripeConfigured: isStripeCheckoutConfigured(),
    creditsStoredInRedis: isListingCreditsConfigured(),
    demoImageUrl: getListingDemoImageUrl(),
    dailyLimit: daily.dailyLimit,
    dailyWindowMs: daily.windowMs,
    canGenerateToday: daily.canGenerateToday && creditsRemaining > 0,
    canCheckoutToday: daily.canCheckoutToday,
    generateRetryAfterSeconds: daily.generateRetryAfterSeconds,
    checkoutRetryAfterSeconds: daily.checkoutRetryAfterSeconds,
    creditsStatusMessage: formatCreditsStatusMessage(creditsRemaining),
    uploadRetentionHours: getUploadRetentionHours(),
    accessNote:
      "No free generations. Complete Stripe checkout to get paid credits - 1 credit = 1 generate. No account required. Don't worry this is just test mode - you won't be charged anything.",
  });
}

export async function POST(req: Request): Promise<NextResponse<OkBody | ErrBody>> {
  if (!isListingCreditsConfigured() || !isRedisConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Listing credits require Redis. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.",
        code: "credits_not_configured",
      },
      { status: 503 },
    );
  }

  if (!isListingLlmConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        error: "GEMINI_API_KEY is not configured on the server.",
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

  const record =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : null;

  const imageUrl =
    record && typeof record.imageUrl === "string" ? record.imageUrl.trim() : null;

  if (!imageUrl) {
    return NextResponse.json(
      { ok: false, error: "Missing \"imageUrl\" string", code: "bad_request" },
      { status: 400 },
    );
  }

  if (!isAllowedListingImageUrl(imageUrl)) {
    return NextResponse.json(
      {
        ok: false,
        error: "imageUrl must be an HTTPS UploadThing CDN URL.",
        code: "invalid_image_url",
      },
      { status: 400 },
    );
  }

  const locale =
    record && typeof record.locale === "string" ? record.locale : undefined;
  const marketplace =
    record && typeof record.marketplace === "string"
      ? record.marketplace
      : undefined;
  const uploadthingKey =
    record && typeof record.uploadthingKey === "string"
      ? record.uploadthingKey
      : undefined;

  const { sessionId, setCookie } = await resolveListingSession();

  let creditBalance = 0;
  try {
    creditBalance = await getCreditBalance(sessionId);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Credit check failed";
    return NextResponse.json(
      { ok: false, error: message, code: "credit_error" },
      { status: 503 },
    );
  }

  if (creditBalance <= 0) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "No paid credits. Use Stripe checkout (test mode) to purchase credits before generating — no account required.",
        code: "credits_required",
      },
      { status: 402 },
    );
  }

  const dailyGen = await checkListingGenerationDailyLimit(sessionId);
  if (!dailyGen.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Daily generation limit reached (1 per day). Try again in ${dailyGen.retryAfterSeconds} seconds.`,
        code: "daily_generation_limited",
      },
      {
        status: 429,
        headers: { "Retry-After": String(dailyGen.retryAfterSeconds) },
      },
    );
  }

  const usedCredit = await tryConsumeCredit(sessionId);
  if (!usedCredit) {
    return NextResponse.json(
      {
        ok: false,
        error: "Could not use a credit. Refresh and try again.",
        code: "credit_error",
      },
      { status: 503 },
    );
  }

  try {
    const { listing, provider, model } = await generateListingDraft(imageUrl, {
      timeoutMs: TIMEOUT_MS,
      locale,
      marketplace,
    });

    if (!listing.isProductImage) {
      if (usedCredit) {
        await addCredits(sessionId, 1).catch(() => undefined);
      }
      return NextResponse.json(
        {
          ok: false,
          error:
            "This does not look like a product image. Upload a clear photo of an item for sale.",
          code: "not_product_image",
        },
        { status: 422 },
      );
    }

    let runId: string | null = null;
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from("listing_runs")
        .insert({
          session_id: sessionId,
          image_url: imageUrl,
          uploadthing_key: uploadthingKey ?? null,
          ai_provider: provider,
          ai_model: model,
          listing_json: listing,
        })
        .select("id")
        .single();

      if (error) {
        throw new Error(`Failed to save listing run: ${error.message}`);
      }
      runId = data.id;
    }

    if (
      uploadthingKey &&
      !isDemoListingImage(imageUrl)
    ) {
      await deleteListingUpload(uploadthingKey).catch(() => undefined);
    }

    const creditsRemaining = await getCreditBalance(sessionId).catch(() => 0);

    const res = NextResponse.json({
      ok: true,
      data: listing,
      runId,
      provider,
      model,
      creditsRemaining,
    } satisfies OkBody);

    if (setCookie) {
      applyListingSessionCookie(res, sessionId);
    }

    return res;
  } catch (e) {
    if (usedCredit) {
      await addCredits(sessionId, 1).catch(() => undefined);
    }

    if (e instanceof ZodError) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "The model returned JSON that did not match the expected schema. Try again.",
          code: "invalid_model_json",
        },
        { status: 502 },
      );
    }
    if (e instanceof Error && e.message === "Model returned invalid JSON") {
      return NextResponse.json(
        {
          ok: false,
          error: "The model did not return valid JSON. Try again.",
          code: "invalid_model_json",
        },
        { status: 502 },
      );
    }
    const message = e instanceof Error ? e.message : "Unknown error";
    const aborted = e instanceof Error && e.name === "AbortError";
    return NextResponse.json(
      {
        ok: false,
        error: aborted ? "Request timed out" : message,
        code: aborted ? "timeout" : "upstream_error",
      },
      { status: aborted ? 504 : 502 },
    );
  }
}

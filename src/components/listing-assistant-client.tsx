"use client";

import "@uploadthing/react/styles.css";

import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CreditCard, Download, ImageIcon, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { ListingDraft } from "@/lib/listing-schema";
import { UploadDropzone } from "@/lib/uploadthing";
import { formatCreditsStatusMessage } from "@/lib/listing-credits-status";
import { cn } from "@/lib/utils";

type ApiOk = {
  ok: true;
  data: ListingDraft;
  runId: string | null;
  provider: string;
  model: string;
  creditsRemaining: number;
};

type ApiErr = { ok: false; error: string; code?: string };

type StatusResponse = {
  configured: boolean;
  uploadthingConfigured: boolean;
  supabaseConfigured: boolean;
  freeGenerations: number;
  creditsRemaining: number;
  demoImageUrl: string | null;
  creditsPerPack: number;
  stripeConfigured: boolean;
  accessNote?: string;
  creditsStatusMessage?: string;
  canGenerateToday?: boolean;
  canCheckoutToday?: boolean;
  dailyLimit?: number;
  generateRetryAfterSeconds?: number | null;
  checkoutRetryAfterSeconds?: number | null;
  uploadRetentionHours?: number;
};

const apiFetch = (input: RequestInfo | URL, init?: RequestInit) =>
  fetch(input, { ...init, credentials: "include" });

const inputClass = cn(
  "flex w-full rounded-md border border-input bg-background/80 px-3 py-2 text-sm",
  "text-foreground shadow-sm outline-none transition-colors",
  "placeholder:text-muted-foreground",
  "focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50",
  "disabled:cursor-not-allowed disabled:opacity-50",
);

function downloadJson(data: ListingDraft) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "product-listing.json";
  a.click();
  URL.revokeObjectURL(url);
}

async function fetchListingStatus(): Promise<StatusResponse | null> {
  try {
    const res = await apiFetch("/api/listing");
    if (!res.ok) return null;
    return (await res.json()) as StatusResponse;
  } catch {
    return null;
  }
}

export function ListingAssistantClient() {
  const searchParams = useSearchParams();
  const checkoutStatus = searchParams.get("checkout");
  const stripeCheckoutSessionId = searchParams.get("session_id");
  const [verifyingCheckout, setVerifyingCheckout] = useState(false);
  const [checkoutMessage, setCheckoutMessage] = useState<string | null>(null);

  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploadKey, setUploadKey] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ListingDraft | null>(null);
  const [locale, setLocale] = useState("");
  const [marketplace, setMarketplace] = useState("");

  useEffect(() => {
    let cancelled = false;
    void fetchListingStatus().then((data) => {
      if (!cancelled && data) setStatus(data);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (checkoutStatus !== "success" || !stripeCheckoutSessionId?.startsWith("cs_")) {
      return;
    }

    let cancelled = false;

    void Promise.resolve()
      .then(() => {
        if (cancelled) return;
        setVerifyingCheckout(true);
        setCheckoutMessage(null);
        return apiFetch("/api/stripe/verify-checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ checkoutSessionId: stripeCheckoutSessionId }),
        });
      })
      .then(async (res) => {
        if (cancelled || !res) return;
        const json = (await res.json()) as
          | {
              ok: true;
              creditsRemaining: number;
              creditsAdded: number;
              alreadyGranted: boolean;
            }
          | { ok: false; error: string };

        if (cancelled) return;

        if (!json.ok) {
          setCheckoutMessage(json.error);
          return;
        }

        setCheckoutMessage(formatCreditsStatusMessage(json.creditsRemaining));
        const data = await fetchListingStatus();
        if (!cancelled && data) setStatus(data);
      })
      .catch(() => {
        if (!cancelled) {
          setCheckoutMessage(
            "Could not verify checkout. If you use webhooks locally, run stripe listen; otherwise refresh in a moment.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setVerifyingCheckout(false);
      });

    return () => {
      cancelled = true;
    };
  }, [checkoutStatus, stripeCheckoutSessionId]);

  async function onGenerate() {
    if (!imageUrl) {
      setError("Upload a product image first.");
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const res = await apiFetch("/api/listing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageUrl,
          uploadthingKey: uploadKey ?? undefined,
          locale: locale.trim() || undefined,
          marketplace: marketplace.trim() || undefined,
        }),
      });
      const json = (await res.json()) as ApiOk | ApiErr;

      if (!json.ok) {
        setError(json.error);
        return;
      }

      setDraft(json.data);
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              creditsRemaining: json.creditsRemaining,
              creditsStatusMessage: formatCreditsStatusMessage(
                json.creditsRemaining,
              ),
              canGenerateToday: json.creditsRemaining > 0,
            }
          : prev,
      );
      setCheckoutMessage(formatCreditsStatusMessage(json.creditsRemaining));
    } catch {
      setError("Network error — try again.");
    } finally {
      setLoading(false);
    }
  }

  async function onBuyCredits() {
    setCheckoutLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/api/stripe/checkout", { method: "POST" });
      const json = (await res.json()) as { ok: true; url: string } | ApiErr;
      if (!json.ok) {
        setError(json.error);
        return;
      }
      window.location.href = json.url;
    } catch {
      setError("Could not start checkout.");
    } finally {
      setCheckoutLoading(false);
    }
  }

  function updateDraft<K extends keyof ListingDraft>(
    key: K,
    value: ListingDraft[K],
  ) {
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  function useDemoImage() {
    if (!status?.demoImageUrl) return;
    setImageUrl(status.demoImageUrl);
    setUploadKey(null);
    setDraft(null);
    setError(null);
  }

  function copyCaption() {
    const caption = draft?.marketplaceBlocks?.instagramCaption;
    if (!caption) return;
    void navigator.clipboard.writeText(caption);
  }

  const creditsRemaining = status?.creditsRemaining ?? 0;
  const hasCredits = creditsRemaining > 0;
  const creditsPerPack = status?.creditsPerPack ?? 1;
  const canGenerateToday = status?.canGenerateToday ?? false;
  const canCheckoutToday = status?.canCheckoutToday ?? true;
  const creditsLine =
    checkoutMessage ??
    status?.creditsStatusMessage ??
    formatCreditsStatusMessage(creditsRemaining);

  return (
    <div className="space-y-10">
      <p className="rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-foreground">
        {verifyingCheckout ? "Verifying Stripe checkout…" : creditsLine}
      </p>
      {checkoutStatus === "cancel" ? (
        <p className="rounded-md border border-border/60 bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          Checkout cancelled.
        </p>
      ) : null}
      <Card className="border-border/60 bg-card/40 backdrop-blur-sm">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Product image</CardTitle>
              <CardDescription>
                Upload a photo or use the predefined demo image to test without uploading
                each time. Analysis runs on the server.
              </CardDescription>
            </div>
            <Badge variant="secondary">Review before use</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {!status?.uploadthingConfigured ? (
            <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-200">
              UploadThing is not configured. Set UPLOADTHING_TOKEN to enable uploads.
            </p>
          ) : (
            <UploadDropzone
              endpoint="productImage"
              onUploadBegin={() => {
                setUploading(true);
                setError(null);
              }}
              onClientUploadComplete={(files) => {
                setUploading(false);
                const file = files[0];
                if (!file) return;
                setImageUrl(file.url);
                setUploadKey(file.key);
                setDraft(null);
              }}
              onUploadError={(err) => {
                setUploading(false);
                setError(err.message);
              }}
              className="border-dashed border-border/80 bg-background/40"
            />
          )}

          {status?.demoImageUrl ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-2"
                disabled={uploading || loading}
                onClick={useDemoImage}
              >
                <ImageIcon className="h-4 w-4" />
                Use demo product image
              </Button>
              {imageUrl === status.demoImageUrl ? (
                <span className="text-xs text-muted-foreground">
                  Using predefined demo image from server config
                </span>
              ) : null}
            </div>
          ) : null}

          {imageUrl ? (
            <div className="relative mx-auto aspect-square w-full max-w-xs overflow-hidden rounded-lg border border-border/60 bg-muted/30">
              <Image
                src={imageUrl}
                alt="Uploaded product"
                fill
                className="object-contain"
                sizes="(max-width: 384px) 100vw"
                unoptimized
              />
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label htmlFor="listing-locale" className="text-sm font-medium">
                Locale / market (optional)
              </label>
              <input
                id="listing-locale"
                value={locale}
                onChange={(e) => setLocale(e.target.value)}
                placeholder="e.g. Indonesia, en-US"
                className={inputClass}
                disabled={loading}
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="listing-marketplace" className="text-sm font-medium">
                Marketplace (optional)
              </label>
              <input
                id="listing-marketplace"
                value={marketplace}
                onChange={(e) => setMarketplace(e.target.value)}
                placeholder="e.g. Amazon, Lazada, Shopee, Tokopedia"
                className={inputClass}
                disabled={loading}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              disabled={
                loading ||
                uploading ||
                !imageUrl ||
                !status?.configured ||
                !hasCredits ||
                !canGenerateToday
              }
              onClick={() => void onGenerate()}
            >
              {loading ? (
                <>
                  <Loader2 className="animate-spin" />
                  Generating listing…
                </>
              ) : (
                "Generate listing"
              )}
            </Button>
            {status?.stripeConfigured ? (
              <Button
                type="button"
                variant="outline"
                disabled={
                  checkoutLoading ||
                  !canCheckoutToday ||
                  hasCredits
                }
                onClick={() => void onBuyCredits()}
                className="gap-2"
              >
                {checkoutLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CreditCard className="h-4 w-4" />
                )}
                Buy credits (test mode)
              </Button>
            ) : null}
          </div>

          <p className="text-xs text-muted-foreground">
            {status?.accessNote ??
              "No free generations. Paid credits live in Redis; Stripe checkout adds credits for this browser session — no signup."}
            <br />
            Uploaded images are deleted after a successful generate, or
            within {status?.uploadRetentionHours ?? 24}h if unused.
            <br />
            Limits: 1 Stripe purchase and 1 generation per browser session per day.
            {!canCheckoutToday && status?.checkoutRetryAfterSeconds ? (
              <>
                {" "}
                Next checkout available in ~{Math.ceil(status.checkoutRetryAfterSeconds / 3600)}h.
              </>
            ) : null}
            {!canGenerateToday && hasCredits && status?.generateRetryAfterSeconds ? (
              <>
                {" "}
                Generation limit resets in ~{Math.ceil(status.generateRetryAfterSeconds / 3600)}h.
              </>
            ) : null}
            {!hasCredits && status?.stripeConfigured && canCheckoutToday ? (
              <>
                {" "}
                Buy {creditsPerPack}{" "} credit via Stripe to unlock today&apos;s generation.
              </>
            ) : null}
            {status?.stripeConfigured
              ? " Test mode only; use card 4242 4242 4242 4242."
              : null}
          </p>

          {error ? (
            <p
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              role="alert"
            >
              {error}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {draft ? (
        <div className="space-y-6">
          <Card className="border-border/60 bg-card/40">
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4 space-y-0">
              <div>
                <CardTitle>Listing draft</CardTitle>
                <CardDescription>{draft.disclaimer}</CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => downloadJson(draft)}
                >
                  <Download className="h-4 w-4" />
                  Download JSON
                </Button>
                {draft.marketplaceBlocks?.instagramCaption ? (
                  <Button type="button" variant="outline" size="sm" onClick={copyCaption}>
                    Copy Instagram caption
                  </Button>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Title</label>
                <input
                  value={draft.title}
                  onChange={(e) => updateDraft("title", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Category</label>
                <input
                  value={draft.category}
                  onChange={(e) => updateDraft("category", e.target.value)}
                  className={inputClass}
                />
              </div>
              {draft.subcategory ? (
                <div className="space-y-2">
                  <label className="text-sm font-medium">Subcategory</label>
                  <input
                    value={draft.subcategory}
                    onChange={(e) => updateDraft("subcategory", e.target.value)}
                    className={inputClass}
                  />
                </div>
              ) : null}
              <div className="space-y-2">
                <label className="text-sm font-medium">Short description</label>
                <textarea
                  value={draft.shortDescription}
                  onChange={(e) => updateDraft("shortDescription", e.target.value)}
                  rows={2}
                  className={cn(inputClass, "min-h-[72px] resize-y")}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Long description</label>
                <textarea
                  value={draft.longDescription}
                  onChange={(e) => updateDraft("longDescription", e.target.value)}
                  rows={6}
                  className={cn(inputClass, "min-h-[140px] resize-y")}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Tags (comma-separated)</label>
                <input
                  value={draft.tags.join(", ")}
                  onChange={(e) =>
                    updateDraft(
                      "tags",
                      e.target.value
                        .split(",")
                        .map((t) => t.trim())
                        .filter(Boolean),
                    )
                  }
                  className={inputClass}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Confidence: {Math.round(draft.confidence * 100)}%
              </p>
              {draft.assumptions.length > 0 ? (
                <ul className="list-inside list-disc text-sm text-muted-foreground">
                  {draft.assumptions.map((a, i) => (
                    <li key={`assumption-${i}`}>{a}</li>
                  ))}
                </ul>
              ) : null}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

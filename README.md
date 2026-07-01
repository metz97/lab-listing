# AI Listing Generator

![CI](https://github.com/metz97/lab-listing/actions/workflows/ci.yml/badge.svg)

Upload a product photo and get marketplace-ready titles, descriptions, tags, and attributes — structured JSON from Gemini vision, with a human-in-the-loop editor before you export.

## Tech stack

`Next.js` · `TypeScript` · `Tailwind v4` · `Gemini Vision` · `UploadThing` · `Supabase` · `Stripe (test mode)` · `Upstash Redis` · `Zod`

## Features

- **Photo upload** — drag-and-drop product images via UploadThing (1 MB max, server-validated).
- **Structured listing JSON** — Gemini vision returns a Zod-validated `ListingDraft` (title, short/long description, category, tags, attributes, SEO keywords, marketplace blocks, confidence, assumptions).
- **Human-in-the-loop editing** — every field is editable in the browser before you download JSON or copy an Instagram caption.
- **Credit system** — paid credits tracked per anonymous browser session in Upstash Redis; no signup.
- **Stripe test-mode checkout** — buy a credit pack with card `4242 4242 4242 4242`; credits granted idempotently via webhook or on-return verification.
- **Audit trail** — each generation is optionally recorded in Supabase (`listing_sessions`, `listing_runs`).
- **Guardrails** — daily per-session generation/checkout limits, upload retention/cleanup, and a not-a-product-image check that refunds the credit.

## Architecture / data flow

```
Browser
  │  1. Upload image  ─────────────►  UploadThing  (returns https CDN url + key)
  │
  │  2. POST /api/listing { imageUrl, key }
  ▼
Next.js route (nodejs, force-dynamic)
  ├─ check credits (Upstash Redis)         ── consume 1 credit atomically (Lua)
  ├─ check daily limit (Upstash Ratelimit)
  ├─ fetch image → base64 → Gemini vision  ── returns JSON, validated by Zod
  ├─ if not a product image → refund credit
  ├─ record run in Supabase (service role) ── optional audit trail
  └─ delete the uploaded image (UploadThing admin)
  ▼
Browser renders an editable draft → download JSON / copy caption

Stripe checkout:  POST /api/stripe/checkout → hosted Checkout (test mode)
                  webhook / verify-checkout → grant credits in Redis (idempotent)
```

External SDK clients (Stripe, Supabase, Upstash Redis, UploadThing) are all constructed **lazily** inside functions, and every API route is `dynamic = "force-dynamic"`, so the app builds and imports cleanly with no secrets set.

## Getting started

```bash
git clone https://github.com/metz97/lab-listing.git
cd lab-listing
npm install
cp .env.example .env   # then fill in the values you want
npm run dev
```

Then wire up the services you need (all optional for a local build, required for full functionality):

1. **Supabase** — create a project, then run the SQL in `supabase/migrations/` (in order) via the SQL editor or the Supabase CLI. Set `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
2. **UploadThing** — create an app, copy its token into `UPLOADTHING_TOKEN`.
3. **Upstash Redis** — create a Redis database, copy the REST URL/token into `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`. Required for the credit system and daily limits.
4. **Stripe (test mode)** — grab your **test** secret key (`STRIPE_SECRET_KEY`), create a product + price and copy the **price id** (`STRIPE_PRICE_ID_CREDITS`, must start with `price_`), and set a webhook secret (`STRIPE_WEBHOOK_SECRET`). Locally, forward events with `stripe listen --forward-to localhost:3000/api/stripe/webhook`.
5. **Gemini** — set `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`).

```bash
npm run dev      # start the dev server
npm run lint     # eslint
npm run test     # vitest
npm run build    # production build (works with no real secrets)
```

## Environment variables

| Name | Required? | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes (to generate) | Google Generative Language API key for vision analysis. |
| `GEMINI_MODEL` | No | Model id; defaults to `gemini-2.0-flash`. |
| `NEXT_PUBLIC_SUPABASE_URL` | No | Supabase project URL (audit trail). |
| `SUPABASE_SERVICE_ROLE_KEY` | No | Supabase service-role key (server only). |
| `UPLOADTHING_TOKEN` | Yes (to upload) | UploadThing app token for uploads + cleanup. |
| `STRIPE_SECRET_KEY` | Yes (for credits) | Stripe **test-mode** secret key. |
| `STRIPE_PRICE_ID_CREDITS` | Yes (for credits) | Test-mode price id; must start with `price_`. |
| `STRIPE_CREDITS_PER_PACK` | No | Credits granted per checkout; defaults to `1`. |
| `STRIPE_WEBHOOK_SECRET` | Yes (for webhook) | Signing secret for `/api/stripe/webhook`. |
| `UPSTASH_REDIS_REST_URL` | Yes (for credits) | Upstash Redis REST URL (credits + rate limits). |
| `UPSTASH_REDIS_REST_TOKEN` | Yes (for credits) | Upstash Redis REST token. |
| `NEXT_PUBLIC_SITE_URL` | No | Base URL for Stripe redirects; defaults to `http://localhost:3000`. |
| `NEXT_PUBLIC_PORTFOLIO_URL` | No | Target of the "Back to portfolio" link; falls back to `#`. |
| `LISTING_DEMO_IMAGE_URL` | No | UploadThing CDN URL of a demo product image. |
| `LISTING_UPLOAD_RETENTION_HOURS` | No | Hours to keep an unused upload; defaults to `24`. |
| `LISTING_DAILY_LIMIT_MAX` | No | Daily generation/checkout limit per session; defaults to `1`. |
| `LISTING_DAILY_WINDOW_MS` | No | Daily limit window in ms; defaults to `86400000`. |

> **Stripe is TEST MODE only.** Use test keys and the test card `4242 4242 4242 4242`. `STRIPE_PRICE_ID_CREDITS` must be a **price id** (starts with `price_`), not a product id (`prod_`).

![AI Listing Generator screenshot](docs/lab-listing.png)

## Part of my portfolio

This is a standalone extraction of one lab from my portfolio. See more at https://khalidahmad.dev

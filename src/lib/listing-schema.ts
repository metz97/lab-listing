import { z } from "zod";

export const listingDraftSchema = z.object({
  category: z.string(),
  subcategory: z.string().optional(),
  title: z.string(),
  shortDescription: z.string(),
  longDescription: z.string(),
  tags: z.array(z.string()),
  attributes: z.record(z.string(), z.string()),
  seoKeywords: z.array(z.string()),
  marketplaceBlocks: z
    .object({
      marketplaceTitle: z.string().optional(),
      instagramCaption: z.string().optional(),
    })
    .optional(),
  confidence: z.number().min(0).max(1),
  assumptions: z.array(z.string()),
  disclaimer: z.string(),
  isProductImage: z.boolean(),
});

export type ListingDraft = z.infer<typeof listingDraftSchema>;

export const LISTING_JSON_SHAPE_DESCRIPTION = `
Return a single JSON object with exactly these keys (all required unless noted):
- "category": string — primary product category (e.g. Footwear, Electronics).
- "subcategory": string (optional) — finer category when clear.
- "title": string — marketplace-ready title, max ~120 characters.
- "shortDescription": string — 1–2 sentences for listing preview.
- "longDescription": string — 2–5 paragraphs, bullet-friendly; use cautious language ("appears to be", "likely").
- "tags": string[] — 5–12 search tags.
- "attributes": object — string keys to string values (e.g. color, material, brandGuess, condition, style). Only include what is visible or strongly inferred.
- "seoKeywords": string[] — 5–10 SEO phrases.
- "marketplaceBlocks": object (optional) with "marketplaceTitle" and "instagramCaption" strings.
- "confidence": number — 0 to 1 overall confidence in the listing.
- "assumptions": string[] — 2–6 notes when the image is ambiguous.
- "disclaimer": string — short note that output is AI-generated and must be verified.
- "isProductImage": boolean — false if the image is not a sellable product (selfie, meme, screenshot, etc.).
`.trim();

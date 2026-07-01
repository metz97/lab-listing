import { describe, expect, it } from "vitest";

import { listingDraftSchema } from "@/lib/listing-schema";

function validDraft() {
  return {
    category: "Footwear",
    subcategory: "Sneakers",
    title: "Retro Running Sneakers",
    shortDescription: "Lightweight sneakers with a retro silhouette.",
    longDescription: "These appear to be casual running sneakers...",
    tags: ["sneakers", "running", "retro"],
    attributes: { color: "white", material: "mesh" },
    seoKeywords: ["retro sneakers", "running shoes"],
    marketplaceBlocks: {
      marketplaceTitle: "Retro Running Sneakers - Unisex",
      instagramCaption: "Step into retro. #sneakers",
    },
    confidence: 0.82,
    assumptions: ["Brand not clearly visible"],
    disclaimer: "AI-generated; verify before publishing.",
    isProductImage: true,
  };
}

describe("listingDraftSchema", () => {
  it("accepts a valid draft", () => {
    const result = listingDraftSchema.safeParse(validDraft());
    expect(result.success).toBe(true);
  });

  it("accepts a draft without the optional fields", () => {
    const draft = validDraft();
    delete (draft as Record<string, unknown>).subcategory;
    delete (draft as Record<string, unknown>).marketplaceBlocks;
    const result = listingDraftSchema.safeParse(draft);
    expect(result.success).toBe(true);
  });

  it("rejects a draft missing a required field", () => {
    const draft = validDraft();
    delete (draft as Record<string, unknown>).title;
    const result = listingDraftSchema.safeParse(draft);
    expect(result.success).toBe(false);
  });

  it("rejects a draft with a wrongly-typed field", () => {
    const draft = { ...validDraft(), tags: "not-an-array" };
    const result = listingDraftSchema.safeParse(draft);
    expect(result.success).toBe(false);
  });

  it("rejects when isProductImage is not a boolean", () => {
    const draft = { ...validDraft(), isProductImage: "yes" };
    const result = listingDraftSchema.safeParse(draft);
    expect(result.success).toBe(false);
  });

  it("rejects a confidence value outside 0..1", () => {
    const draft = { ...validDraft(), confidence: 1.5 };
    const result = listingDraftSchema.safeParse(draft);
    expect(result.success).toBe(false);
  });
});

import { describe, expect, it } from "vitest";

import { isAllowedListingImageUrl } from "@/lib/listing-image-url";

describe("isAllowedListingImageUrl", () => {
  it("accepts https UploadThing CDN hosts", () => {
    expect(isAllowedListingImageUrl("https://utfs.io/f/abc123")).toBe(true);
    expect(isAllowedListingImageUrl("https://abc.ufs.sh/f/xyz")).toBe(true);
    expect(
      isAllowedListingImageUrl("https://uploadthing.com/f/thing.png"),
    ).toBe(true);
  });

  it("accepts subdomains of allowed hosts", () => {
    expect(isAllowedListingImageUrl("https://cdn.utfs.io/f/img.jpg")).toBe(true);
  });

  it("rejects non-https URLs", () => {
    expect(isAllowedListingImageUrl("http://utfs.io/f/abc")).toBe(false);
  });

  it("rejects disallowed hosts", () => {
    expect(isAllowedListingImageUrl("https://evil.com/f/abc")).toBe(false);
    expect(isAllowedListingImageUrl("https://notutfs.io.evil.com/x")).toBe(
      false,
    );
  });

  it("rejects a host that merely contains an allowed suffix as a substring", () => {
    expect(isAllowedListingImageUrl("https://myuploadthing.com/f/x")).toBe(
      false,
    );
  });

  it("rejects junk / unparseable input", () => {
    expect(isAllowedListingImageUrl("not a url")).toBe(false);
    expect(isAllowedListingImageUrl("")).toBe(false);
    expect(isAllowedListingImageUrl("javascript:alert(1)")).toBe(false);
  });
});

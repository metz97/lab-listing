const ALLOWED_HOST_SUFFIXES = [
  "utfs.io",
  "uploadthing.com",
  "ufs.sh",
] as const;

/** UploadThing CDN URL for portfolio demos (server env only). */
export function getListingDemoImageUrl(): string | null {
  const raw = process.env.LISTING_DEMO_IMAGE_URL?.trim();
  if (!raw || !isAllowedListingImageUrl(raw)) return null;
  return raw;
}

export function isAllowedListingImageUrl(raw: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;

  const host = parsed.hostname.toLowerCase();
  return ALLOWED_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`),
  );
}

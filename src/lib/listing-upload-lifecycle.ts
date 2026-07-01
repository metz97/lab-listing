import { deleteUploadThingFiles } from "@/lib/uploadthing-admin";
import { getListingDemoImageUrl } from "@/lib/listing-image-url";
import { getRedis, isRedisConfigured } from "@/lib/redis";

const PENDING_SET_KEY = "porto:listing:pending_upload_keys";

function uploadMetaKey(fileKey: string): string {
  return `porto:listing:upload:${fileKey}`;
}

function readRetentionSeconds(): number {
  const hoursRaw = process.env.LISTING_UPLOAD_RETENTION_HOURS?.trim();
  const hours = hoursRaw ? Number.parseInt(hoursRaw, 10) : 24;
  const safeHours = Number.isFinite(hours) && hours > 0 ? hours : 24;
  return safeHours * 60 * 60;
}

export function getUploadRetentionHours(): number {
  return readRetentionSeconds() / 60 / 60;
}

export function isDemoListingImage(imageUrl: string): boolean {
  const demo = getListingDemoImageUrl();
  return Boolean(demo && demo === imageUrl.trim());
}

/** Track upload until AI completes or retention cron runs. */
export async function registerPendingListingUpload(
  fileKey: string,
  imageUrl: string,
): Promise<void> {
  if (!isRedisConfigured() || !fileKey.trim()) return;

  const redis = getRedis();
  const ttl = readRetentionSeconds();
  const meta = JSON.stringify({
    uploadedAt: Date.now(),
    url: imageUrl,
  });

  await Promise.all([
    redis.sadd(PENDING_SET_KEY, fileKey),
    redis.set(uploadMetaKey(fileKey), meta, { ex: ttl }),
  ]);
}

/** Remove file from UploadThing and drop pending markers. */
export async function deleteListingUpload(fileKey: string): Promise<void> {
  if (!fileKey.trim()) return;

  try {
    await deleteUploadThingFiles(fileKey);
  } catch {
    /* best-effort — file may already be gone */
  }

  if (!isRedisConfigured()) return;

  const redis = getRedis();
  await Promise.all([
    redis.srem(PENDING_SET_KEY, fileKey),
    redis.del(uploadMetaKey(fileKey)),
  ]);
}

export type CleanupUploadsResult = {
  scanned: number;
  deleted: number;
  errors: number;
};

/** Delete uploads older than retention (abandoned before generate). */
export async function cleanupExpiredListingUploads(): Promise<CleanupUploadsResult> {
  if (!isRedisConfigured()) {
    return { scanned: 0, deleted: 0, errors: 0 };
  }

  const redis = getRedis();
  const keys = await redis.smembers<string[]>(PENDING_SET_KEY);
  const list = Array.isArray(keys) ? keys : [];
  const retentionMs = readRetentionSeconds() * 1000;
  const now = Date.now();

  let deleted = 0;
  let errors = 0;

  for (const fileKey of list) {
    if (typeof fileKey !== "string" || !fileKey) continue;

    try {
      const raw = await redis.get<string>(uploadMetaKey(fileKey));
      const uploadedAt =
        raw && typeof raw === "string"
          ? (JSON.parse(raw) as { uploadedAt?: number }).uploadedAt
          : undefined;

      const expired =
        uploadedAt === undefined || now - uploadedAt >= retentionMs;

      if (expired) {
        await deleteListingUpload(fileKey);
        deleted += 1;
      }
    } catch {
      errors += 1;
    }
  }

  return { scanned: list.length, deleted, errors };
}

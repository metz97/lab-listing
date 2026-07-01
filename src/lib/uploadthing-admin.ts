import { UTApi } from "uploadthing/server";

let utapi: UTApi | null = null;

export function getUploadThingAdmin(): UTApi {
  if (utapi) return utapi;

  const token = process.env.UPLOADTHING_TOKEN?.trim();
  if (!token) {
    throw new Error("UPLOADTHING_TOKEN is not configured");
  }

  utapi = new UTApi({ token });
  return utapi;
}

export async function deleteUploadThingFiles(
  keys: string | string[],
): Promise<void> {
  const list = Array.isArray(keys) ? keys : [keys];
  if (list.length === 0) return;

  await getUploadThingAdmin().deleteFiles(list);
}

import { createUploadthing, type FileRouter } from "uploadthing/next";
import { UploadThingError } from "uploadthing/server";

import { registerPendingListingUpload } from "@/lib/listing-upload-lifecycle";

const f = createUploadthing();

export const ourFileRouter = {
  productImage: f({
    image: {
      maxFileSize: "1MB",
      maxFileCount: 1,
    },
  })
    .middleware(async () => {
      if (!process.env.UPLOADTHING_TOKEN?.trim()) {
        throw new UploadThingError(
          "UploadThing is not configured. Set UPLOADTHING_TOKEN.",
        );
      }
      return {};
    })
    .onUploadComplete(async ({ file }) => {
      const url = file.ufsUrl ?? file.url;
      await registerPendingListingUpload(file.key, url).catch(() => undefined);
      return { url, key: file.key };
    }),
} satisfies FileRouter;

export type OurFileRouter = typeof ourFileRouter;

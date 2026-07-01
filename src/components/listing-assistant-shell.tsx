"use client";

import { Suspense } from "react";

import { ListingAssistantClient } from "@/components/listing-assistant-client";

export function ListingAssistantShell() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <ListingAssistantClient />
    </Suspense>
  );
}

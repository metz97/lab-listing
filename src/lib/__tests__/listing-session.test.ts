import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { isValidListingSessionId } from "@/lib/listing-session";

describe("isValidListingSessionId", () => {
  it("accepts freshly generated v4 UUIDs", () => {
    for (let i = 0; i < 20; i += 1) {
      expect(isValidListingSessionId(randomUUID())).toBe(true);
    }
  });

  it("accepts a known-good lowercase UUID", () => {
    expect(
      isValidListingSessionId("3f2504e0-4f89-41d3-9a0c-0305e82c3301"),
    ).toBe(true);
  });

  it("rejects malformed or empty values", () => {
    expect(isValidListingSessionId("")).toBe(false);
    expect(isValidListingSessionId("not-a-uuid")).toBe(false);
    expect(isValidListingSessionId("12345")).toBe(false);
  });

  it("rejects a UUID with an out-of-range version nibble", () => {
    // version must be 1-5; this uses 6
    expect(
      isValidListingSessionId("3f2504e0-4f89-61d3-9a0c-0305e82c3301"),
    ).toBe(false);
  });

  it("rejects a UUID with an invalid variant nibble", () => {
    // variant must be 8/9/a/b; this uses 7
    expect(
      isValidListingSessionId("3f2504e0-4f89-41d3-7a0c-0305e82c3301"),
    ).toBe(false);
  });
});

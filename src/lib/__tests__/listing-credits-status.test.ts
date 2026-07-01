import { describe, expect, it } from "vitest";

import { formatCreditsStatusMessage } from "@/lib/listing-credits-status";

describe("formatCreditsStatusMessage", () => {
  it("uses plural wording for zero credits", () => {
    expect(formatCreditsStatusMessage(0)).toBe(
      "0 Credits ready, 0 generations left (no account needed).",
    );
  });

  it("uses singular wording for exactly one credit", () => {
    expect(formatCreditsStatusMessage(1)).toBe(
      "1 Credit ready, 1 generation left (no account needed).",
    );
  });

  it("uses plural wording for multiple credits", () => {
    expect(formatCreditsStatusMessage(5)).toBe(
      "5 Credits ready, 5 generations left (no account needed).",
    );
  });

  it("clamps negative balances to zero", () => {
    expect(formatCreditsStatusMessage(-3)).toBe(
      "0 Credits ready, 0 generations left (no account needed).",
    );
  });

  it("floors fractional balances", () => {
    expect(formatCreditsStatusMessage(2.9)).toBe(
      "2 Credits ready, 2 generations left (no account needed).",
    );
  });
});

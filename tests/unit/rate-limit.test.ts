import { beforeEach, describe, expect, it } from "vitest";
import { pruneRateLimits, rateLimit, resetRateLimits } from "@/lib/rate-limit";

describe("rateLimit", () => {
  beforeEach(resetRateLimits);

  it("allows up to the limit then refuses", () => {
    const now = 1_000_000;
    for (let i = 0; i < 3; i += 1) {
      expect(rateLimit("k", 3, 60_000, now).allowed).toBe(true);
    }
    const refused = rateLimit("k", 3, 60_000, now);
    expect(refused.allowed).toBe(false);
    expect(refused.retryAfterSeconds).toBe(60);
  });

  it("starts again after the window", () => {
    const now = 1_000_000;
    rateLimit("k", 1, 60_000, now);
    expect(rateLimit("k", 1, 60_000, now).allowed).toBe(false);
    expect(rateLimit("k", 1, 60_000, now + 60_001).allowed).toBe(true);
  });

  it("keeps keys apart", () => {
    const now = 1_000_000;
    rateLimit("a", 1, 60_000, now);
    expect(rateLimit("b", 1, 60_000, now).allowed).toBe(true);
  });

  it("prunes expired buckets", () => {
    rateLimit("k", 1, 1_000, 1_000);
    pruneRateLimits(10_000);
    expect(rateLimit("k", 1, 1_000, 10_001).allowed).toBe(true);
  });
});

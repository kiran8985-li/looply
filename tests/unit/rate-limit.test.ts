/**
 * The rate-limit decision, and the in-process counter.
 *
 * The shared counter has its own test against a real database, because the thing worth proving
 * about it — that two requests at once cannot both slip through — cannot be shown with a fake.
 */

import { describe, expect, it } from "vitest";
import { MemoryRateLimiter } from "@/adapters/rate-limit/memory-rate-limiter";
import { decide, limitKey } from "@/domain/rate-limit";

const NOW = new Date("2026-12-26T12:00:00Z");
const LATER = new Date("2026-12-26T12:00:30Z");

describe("decide", () => {
  it("allows a count at the limit", () => {
    // The count includes this request, so a limit of 5 allows the fifth.
    expect(decide({ count: 5, resetAt: LATER }, 5, NOW)).toMatchObject({ allowed: true });
  });

  it("refuses the one after", () => {
    expect(decide({ count: 6, resetAt: LATER }, 5, NOW)).toMatchObject({ allowed: false });
  });

  it("says how long to wait, rounded up", () => {
    const result = decide({ count: 9, resetAt: new Date("2026-12-26T12:00:30.400Z") }, 5, NOW);
    expect(result.retryAfterSeconds).toBe(31);
  });

  it("never says retry in zero seconds", () => {
    // A client told to wait no time at all comes straight back.
    expect(decide({ count: 9, resetAt: NOW }, 5, NOW).retryAfterSeconds).toBe(1);
  });

  it("never says a negative wait, even if the window has passed", () => {
    const past = new Date("2026-12-26T11:59:00Z");
    expect(decide({ count: 9, resetAt: past }, 5, NOW).retryAfterSeconds).toBe(1);
  });

  it("reports no wait at all when allowed", () => {
    expect(decide({ count: 1, resetAt: LATER }, 5, NOW).retryAfterSeconds).toBe(0);
  });
});

describe("limitKey", () => {
  it("joins the scope and its parts", () => {
    expect(limitKey("join", "main-street", "203.0.113.7")).toBe("join:main-street:203.0.113.7");
  });

  it("lower-cases and trims the parts, so one caller is one bucket", () => {
    expect(limitKey("reset", "  Pat@Venue.example ")).toBe("reset:pat@venue.example");
  });

  it("keeps different scopes apart", () => {
    expect(limitKey("join", "x")).not.toBe(limitKey("checkin", "x"));
  });

  it("works with no parts at all", () => {
    expect(limitKey("signup")).toBe("signup");
  });
});

describe("MemoryRateLimiter", () => {
  it("allows up to the limit and refuses after it", async () => {
    const limiter = new MemoryRateLimiter(() => NOW);
    for (let i = 0; i < 3; i += 1) {
      expect((await limiter.check("k", 3, 60_000)).allowed).toBe(true);
    }
    expect((await limiter.check("k", 3, 60_000)).allowed).toBe(false);
  });

  it("counts each key separately", async () => {
    const limiter = new MemoryRateLimiter(() => NOW);
    await limiter.check("a", 1, 60_000);
    expect((await limiter.check("b", 1, 60_000)).allowed).toBe(true);
  });

  it("starts again once the window has passed", async () => {
    let now = NOW;
    const limiter = new MemoryRateLimiter(() => now);
    await limiter.check("k", 1, 60_000);
    expect((await limiter.check("k", 1, 60_000)).allowed).toBe(false);

    now = new Date(NOW.getTime() + 61_000);
    expect((await limiter.check("k", 1, 60_000)).allowed).toBe(true);
  });

  it("sweeps away only the windows that have ended", async () => {
    let now = NOW;
    const limiter = new MemoryRateLimiter(() => now);
    await limiter.check("short", 5, 1_000);
    await limiter.check("long", 5, 600_000);

    now = new Date(NOW.getTime() + 2_000);
    expect(await limiter.sweep()).toBe(1);
    // The long one is untouched, so its count carries on.
    const after = await limiter.check("long", 1, 600_000);
    expect(after.allowed).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import {
  BACKOFF_MINUTES,
  MAX_ATTEMPTS,
  afterFailure,
  summariseError,
  walletSyncKey,
} from "@/domain/outbox";

const NOW = new Date("2026-12-24T12:00:00Z");

describe("afterFailure", () => {
  it("waits a minute after the first failure", () => {
    const out = afterFailure(0, NOW);
    expect(out).toMatchObject({ giveUp: false, attempts: 1, waitMinutes: 1 });
    if (!out.giveUp) {
      expect(out.nextAttemptAt.toISOString()).toBe("2026-12-24T12:01:00.000Z");
    }
  });

  it("backs off further each time, and then stops growing", () => {
    const waits = Array.from({ length: MAX_ATTEMPTS - 1 }, (_, i) => {
      const out = afterFailure(i, NOW);
      return out.giveUp ? null : out.waitMinutes;
    });
    expect(waits).toEqual(BACKOFF_MINUTES.slice(0, MAX_ATTEMPTS - 1));
    // Never longer than an hour: a venue coming back online should catch up promptly.
    expect(Math.max(...waits.filter((w): w is number => w !== null))).toBe(60);
  });

  it("gives up rather than retrying for ever", () => {
    expect(afterFailure(MAX_ATTEMPTS - 1, NOW)).toEqual({ giveUp: true, attempts: MAX_ATTEMPTS });
    expect(afterFailure(MAX_ATTEMPTS + 5, NOW).giveUp).toBe(true);
  });

  it("rides out an outage of a few hours before giving up", () => {
    let total = 0;
    for (let i = 0; i < MAX_ATTEMPTS - 1; i += 1) {
      const out = afterFailure(i, NOW);
      if (!out.giveUp) total += out.waitMinutes;
    }
    expect(total).toBeGreaterThan(120);
  });
});

describe("walletSyncKey", () => {
  it("is the same for the same card and wallet, so the work coalesces", () => {
    expect(walletSyncKey("card-1", "google")).toBe(walletSyncKey("card-1", "google"));
  });

  it("differs by card and by wallet", () => {
    expect(walletSyncKey("card-1", "google")).not.toBe(walletSyncKey("card-2", "google"));
    expect(walletSyncKey("card-1", "google")).not.toBe(walletSyncKey("card-1", "apple"));
  });
});

describe("summariseError", () => {
  it("takes the message from an Error", () => {
    expect(summariseError(new Error("Google said no"))).toBe("Google said no");
  });

  it("flattens newlines, so one entry stays one line", () => {
    expect(summariseError(new Error("line one\nline two"))).toBe("line one line two");
  });

  it("keeps it short", () => {
    expect(summariseError(new Error("x".repeat(900))).length).toBe(300);
  });

  it("copes with something thrown that is not an Error", () => {
    expect(summariseError("plain string")).toBe("plain string");
    expect(summariseError(undefined)).toBe("undefined");
  });
});

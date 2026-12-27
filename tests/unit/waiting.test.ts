import { describe, expect, it } from "vitest";
import { lapsingIn, pendingSince, waitedFor } from "@/domain/waiting";

const now = new Date("2026-12-28T12:00:00Z");
const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000);

describe("waitedFor", () => {
  it.each([
    [5, "5s"],
    [59, "59s"],
    [120, "2 min"],
    [3600, "1 h"],
    [90000, "1 days"],
  ])("renders %is as %s", (seconds, expected) => {
    expect(waitedFor(ago(seconds), now)).toBe(expected);
  });

  it("never goes negative when a clock runs a little ahead", () => {
    expect(waitedFor(new Date(now.getTime() + 5000), now)).toBe("0s");
  });
});

describe("pendingSince", () => {
  it("is the stale window before now", () => {
    const now = new Date("2026-12-27T12:00:00Z");
    expect(pendingSince(now, 60).toISOString()).toBe("2026-12-27T11:00:00.000Z");
  });

  it("follows whatever the rule says, so the two cannot disagree", () => {
    const now = new Date("2026-12-27T12:00:00Z");
    expect(pendingSince(now, 30).toISOString()).toBe("2026-12-27T11:30:00.000Z");
  });
});

describe("lapsingIn", () => {
  const now = new Date("2026-12-27T12:00:00Z");
  const minutesAgo = (n: number) => new Date(now.getTime() - n * 60_000);

  it("says nothing about a fresh check-in", () => {
    expect(lapsingIn(minutesAgo(5), now, 60)).toBeNull();
  });

  it("warns once it is close", () => {
    // Otherwise staff press Approve on a row that was fine when the page rendered.
    expect(lapsingIn(minutesAgo(55), now, 60)).toBe("lapses in 5 min");
  });

  it("stops counting minutes at the end", () => {
    expect(lapsingIn(minutesAgo(59.5), now, 60)).toBe("lapses in under a minute");
  });

  it("still warns about one that has already lapsed", () => {
    // It should not be on screen at all, but if it is, say so rather than look fine.
    expect(lapsingIn(minutesAgo(90), now, 60)).toBe("lapses in under a minute");
  });

  it("takes the warning window as an argument", () => {
    expect(lapsingIn(minutesAgo(45), now, 60, 20)).toBe("lapses in 15 min");
    expect(lapsingIn(minutesAgo(45), now, 60, 5)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { waitedFor } from "@/domain/waiting";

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

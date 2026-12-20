import { describe, expect, it } from "vitest";
import { formatLondon, isLondonDate, londonDate, sameLondonDay } from "@/domain/london";

describe("londonDate", () => {
  it("formats as YYYY-MM-DD", () => {
    expect(londonDate(new Date("2026-12-28T12:00:00Z"))).toBe("2026-12-28");
    expect(isLondonDate(londonDate(new Date()))).toBe(true);
  });

  it("treats midnight London as the new day in winter (UTC)", () => {
    expect(londonDate(new Date("2026-12-28T23:59:59Z"))).toBe("2026-12-28");
    expect(londonDate(new Date("2026-12-29T00:00:00Z"))).toBe("2026-12-29");
  });

  it("uses British Summer Time, where 23:30 UTC is already the next day", () => {
    expect(londonDate(new Date("2026-07-01T22:59:00Z"))).toBe("2026-07-01");
    expect(londonDate(new Date("2026-07-01T23:30:00Z"))).toBe("2026-07-02");
  });

  it("handles the spring clock change", () => {
    // BST starts 29 March 2026 at 01:00 UTC.
    expect(londonDate(new Date("2026-03-29T00:30:00Z"))).toBe("2026-03-29");
    expect(londonDate(new Date("2026-03-29T23:30:00Z"))).toBe("2026-03-30");
  });

  it("handles the autumn clock change", () => {
    // BST ends 25 October 2026 at 02:00 local.
    expect(londonDate(new Date("2026-10-24T23:30:00Z"))).toBe("2026-10-25");
    expect(londonDate(new Date("2026-10-25T23:30:00Z"))).toBe("2026-10-25");
  });

  it("compares London days, not UTC days", () => {
    const lateJuly1 = new Date("2026-07-01T23:00:00Z"); // 2 July in London
    const earlyJuly2 = new Date("2026-07-02T08:00:00Z");
    expect(sameLondonDay(lateJuly1, earlyJuly2)).toBe(true);
  });

  it("rejects an invalid date", () => {
    expect(() => londonDate(new Date("not a date"))).toThrow(RangeError);
  });

  it("formats a readable London time", () => {
    expect(formatLondon(new Date("2026-12-28T15:05:00Z"))).toContain("2026");
  });
});

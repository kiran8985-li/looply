import { describe, expect, it } from "vitest";
import {
  DEFAULT_TIME_ZONE,
  formatLocal,
  isCalendarDate,
  isKnownTimeZone,
  localDate,
  safeTimeZone,
  sameLocalDay,
} from "@/domain/calendar";

const LONDON = "Europe/London";
const KOLKATA = "Asia/Kolkata";
const NEW_YORK = "America/New_York";

describe("localDate", () => {
  it("formats as YYYY-MM-DD", () => {
    expect(localDate(new Date("2026-12-28T12:00:00Z"), LONDON)).toBe("2026-12-28");
    expect(isCalendarDate(localDate(new Date(), LONDON))).toBe(true);
  });

  it("treats midnight London as the new day in winter", () => {
    expect(localDate(new Date("2026-12-28T23:59:59Z"), LONDON)).toBe("2026-12-28");
    expect(localDate(new Date("2026-12-29T00:00:00Z"), LONDON)).toBe("2026-12-29");
  });

  it("uses British Summer Time, where 23:30 UTC is already the next day", () => {
    expect(localDate(new Date("2026-07-01T22:59:00Z"), LONDON)).toBe("2026-07-01");
    expect(localDate(new Date("2026-07-01T23:30:00Z"), LONDON)).toBe("2026-07-02");
  });

  it("handles the spring and autumn clock changes", () => {
    expect(localDate(new Date("2026-03-29T00:30:00Z"), LONDON)).toBe("2026-03-29");
    expect(localDate(new Date("2026-10-24T23:30:00Z"), LONDON)).toBe("2026-10-25");
  });

  /**
   * The bug this module exists to prevent: one instant is three different calendar days,
   * depending on where the venue is. Measuring every venue in London's day rolls the card
   * over at the wrong hour abroad, every single day, with no error to notice.
   */
  it("gives each venue its own day for the same instant", () => {
    const instant = new Date("2026-12-28T21:30:00Z");
    expect(localDate(instant, LONDON)).toBe("2026-12-28");
    expect(localDate(instant, KOLKATA)).toBe("2026-12-29"); // already tomorrow
    expect(localDate(instant, NEW_YORK)).toBe("2026-12-28");

    const later = new Date("2026-12-29T04:30:00Z");
    expect(localDate(later, LONDON)).toBe("2026-12-29");
    expect(localDate(later, NEW_YORK)).toBe("2026-12-28"); // still yesterday
  });

  it("compares days in the venue's zone, not UTC", () => {
    const a = new Date("2026-07-01T23:00:00Z");
    const b = new Date("2026-07-02T08:00:00Z");
    expect(sameLocalDay(a, b, LONDON)).toBe(true);
    expect(sameLocalDay(a, b, NEW_YORK)).toBe(false);
  });

  it("rejects an invalid date", () => {
    expect(() => localDate(new Date("not a date"), LONDON)).toThrow(RangeError);
  });
});

describe("time zones", () => {
  it.each([LONDON, KOLKATA, NEW_YORK, "Australia/Sydney", "UTC"])("knows %s", (zone) => {
    expect(isKnownTimeZone(zone)).toBe(true);
  });

  it.each(["", "Nowhere/Nothing", "GMT+5", "Europe/Atlantis"])("does not know %s", (zone) => {
    expect(isKnownTimeZone(zone)).toBe(false);
  });

  it("falls back to the platform default rather than throwing", () => {
    expect(safeTimeZone("Nowhere/Nothing")).toBe(DEFAULT_TIME_ZONE);
    expect(safeTimeZone(null)).toBe(DEFAULT_TIME_ZONE);
    expect(safeTimeZone(undefined)).toBe(DEFAULT_TIME_ZONE);
    expect(safeTimeZone(KOLKATA)).toBe(KOLKATA);
  });

  it("never throws on a bad zone, because a stamp must still be possible", () => {
    expect(() => localDate(new Date("2026-12-28T12:00:00Z"), "Nowhere/Nothing")).not.toThrow();
  });
});

describe("formatLocal", () => {
  it("reads in the venue's own zone", () => {
    const instant = new Date("2026-12-28T21:30:00Z");
    expect(formatLocal(instant, LONDON)).toContain("21:30");
    expect(formatLocal(instant, KOLKATA)).toContain("03:00");
  });
});

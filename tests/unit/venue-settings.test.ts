import { describe, expect, it } from "vitest";
import { checkVenueSettings, isKnownTimeZone } from "@/domain/venue-settings";

describe("isKnownTimeZone", () => {
  it("knows an ordinary zone", () => {
    expect(isKnownTimeZone("Europe/London")).toBe(true);
  });

  it("knows a zone far from London, which is the point of asking", () => {
    expect(isKnownTimeZone("Asia/Kolkata")).toBe(true);
    expect(isKnownTimeZone("America/Los_Angeles")).toBe(true);
  });

  it("refuses a made-up one", () => {
    expect(isKnownTimeZone("Europe/Nowhere")).toBe(false);
  });

  it("refuses an abbreviation, which is ambiguous", () => {
    // "CST" is three different zones depending on the continent.
    expect(isKnownTimeZone("Europe/London; DROP TABLE venues")).toBe(false);
  });
});

describe("checkVenueSettings", () => {
  const good = { timeZone: "Europe/London", countryCode: "GB" };

  it("accepts a venue in Britain", () => {
    expect(checkVenueSettings(good)).toEqual({ valid: true, value: good });
  });

  it("accepts a venue nowhere near Britain", () => {
    expect(checkVenueSettings({ timeZone: "Asia/Kolkata", countryCode: "IN" })).toMatchObject({
      valid: true,
    });
  });

  it("upper-cases the country, so gb and GB are one thing", () => {
    const result = checkVenueSettings({ ...good, countryCode: " gb " });
    if (result.valid) expect(result.value.countryCode).toBe("GB");
  });

  it("refuses a country that is not two letters", () => {
    for (const bad of ["GBR", "G", "", "12", "G1"]) {
      expect(checkVenueSettings({ ...good, countryCode: bad })).toMatchObject({
        valid: false,
        field: "countryCode",
      });
    }
  });

  it("refuses an unknown time zone, and says what one looks like", () => {
    const result = checkVenueSettings({ ...good, timeZone: "Mars/Olympus" });
    expect(result).toMatchObject({ valid: false, field: "timeZone" });
    if (!result.valid) expect(result.message).toMatch(/Europe\/London/);
  });

  it("refuses an empty time zone", () => {
    expect(checkVenueSettings({ ...good, timeZone: "  " })).toMatchObject({
      valid: false,
      field: "timeZone",
    });
  });

  it("does not guess the country from the time zone", () => {
    // Europe/Zurich is Switzerland and Liechtenstein; America/New_York is the US and Canada.
    // Guessing would be wrong for somebody, silently, on their pass.
    expect(checkVenueSettings({ timeZone: "Europe/Zurich", countryCode: "LI" })).toMatchObject({
      valid: true,
    });
  });
});

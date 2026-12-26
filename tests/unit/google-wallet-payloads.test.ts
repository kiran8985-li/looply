/**
 * The exact shape of what we send Google. Field names and enum values were checked against the
 * live reference on 20 Dec 2026; these tests pin them so a later edit cannot drift silently.
 */

import { describe, expect, it } from "vitest";
import {
  buildLoyaltyClass,
  buildLoyaltyObject,
  containsAll,
  shortAccountName,
  webCardUrl,
  classIdFor,
  objectIdFor,
  walletId,
} from "@/adapters/wallet/google/payloads";
import { DEFAULT_DISCLAIMER } from "@/domain/types";
import type { PassSubject } from "@/ports/wallet";

const ISSUER = "3388000000012345678";
const OPTIONS = { appBaseUrl: "https://looply.example.invalid" };

const subject: PassSubject = {
  brand: {
    organisationName: "MERKUR Slots",
    disclaimer: "Visit record only. Not a redeemable ticket.",
    brandInk: "#1c2a4a",
    logoUri: null,
  },
  card: { id: "card-1", publicCode: "WEL-0001", status: "active", stamps: 2 },
  cardToken: "Zm9vYmFyYmF6cXV4",
  campaign: {
    id: "campaign-1",
    name: "Festive",
    startsAt: new Date("2026-12-26T00:00:00Z"),
    endsAt: new Date("2027-01-03T23:59:59Z"),
    stampCount: 6,
    stampLabels: ["£5 Cash Match", "Stamp only", "£5 Cash Match", "Stamp only", "£10 Cash Match", "£20 Cash Match"],
    rewardLabel: null,
    rewardExpiryDays: null,
  },
  customerName: "Demo Alex",
  venueName: "Welling",
    venueCountryCode: "GB",
  approvedDates: ["2026-12-26", "2026-12-27"],
};

describe("wallet ids", () => {
  it("uses the issuer id and a safe suffix", () => {
    expect(classIdFor(ISSUER, "campaign-1")).toBe(`${ISSUER}.campaign-campaign-1`);
    expect(objectIdFor(ISSUER, "card-1")).toBe(`${ISSUER}.card-card-1`);
  });

  it("strips characters Google would reject", () => {
    expect(walletId(ISSUER, "a b/c:d")).toBe(`${ISSUER}.a-b-c-d`);
  });
});

describe("the venue's country", () => {
  it("goes on the class, rather than a country of the platform's", () => {
    // A card from a venue in Dublin must not tell a travelling holder it is British.
    const irish = buildLoyaltyClass("3388000000000000001", {
      ...subject,
      venueCountryCode: "IE",
    });
    expect(irish.countryCode).toBe("IE");
  });

  it("is whatever the venue says, with nothing hard-coded alongside it", () => {
    for (const code of ["GB", "IE", "IN", "AU"]) {
      expect(
        buildLoyaltyClass("3388000000000000001", { ...subject, venueCountryCode: code })
          .countryCode,
      ).toBe(code);
    }
  });
});

describe("buildLoyaltyClass", () => {
  const built = buildLoyaltyClass(ISSUER, subject);

  it("identifies the venue and the campaign", () => {
    expect(built.id).toBe(`${ISSUER}.campaign-campaign-1`);
    expect(built.issuerName).toBe("MERKUR Slots");
    expect(built.programName).toBe("Festive card");
    expect(built.countryCode).toBe("GB");
  });

  it("starts under review, as Google requires before publishing access", () => {
    expect(built.reviewStatus).toBe("UNDER_REVIEW");
  });

  it("carries the disclaimer, as every pass must", () => {
    const disclaimer = built.textModulesData?.find((m) => m.id === "disclaimer");
    expect(disclaimer?.body).toContain(DEFAULT_DISCLAIMER);
  });

  it("lists the six stamp labels", () => {
    const stamps = built.textModulesData?.find((m) => m.id === "stamps");
    expect(stamps?.body).toContain("1. £5 Cash Match");
    expect(stamps?.body).toContain("6. £20 Cash Match");
  });

  it("leaves out programLogo when there is no artwork yet", () => {
    expect(built.programLogo).toBeUndefined();
  });

  it("wraps a logo in the Image shape Google documents", () => {
    const withLogo = buildLoyaltyClass(ISSUER, {
      ...subject,
      brand: { ...subject.brand, logoUri: "https://example.invalid/logo.png" },
    });
    expect(withLogo.programLogo).toEqual({
      sourceUri: { uri: "https://example.invalid/logo.png" },
      contentDescription: { defaultValue: { language: "en", value: "MERKUR Slots" } },
    });
  });

  it("sends no merchantLocations in version 1, as decided", () => {
    expect(JSON.stringify(built)).not.toContain("merchantLocation");
    expect(JSON.stringify(built)).not.toContain("locations");
  });
});

describe("buildLoyaltyObject", () => {
  const built = buildLoyaltyObject(ISSUER, subject, OPTIONS);

  it("references its class and the issuer", () => {
    expect(built.id).toBe(`${ISSUER}.card-card-1`);
    expect(built.classId).toBe(`${ISSUER}.campaign-campaign-1`);
  });

  it("shows the stamps as a string balance", () => {
    expect(built.loyaltyPoints).toEqual({ label: "Stamps", balance: { string: "2 / 6" } });
  });

  it("puts the card token in a QR barcode, with the printed code as fallback text", () => {
    expect(built.barcode).toEqual({
      type: "QR_CODE",
      value: "Zm9vYmFyYmF6cXV4",
      alternateText: "WEL-0001",
    });
  });

  it("names the customer and their card", () => {
    expect(built.accountName).toBe("Demo Alex");
    expect(built.accountId).toBe("WEL-0001");
  });

  it("uses the campaign dates as an ISO 8601 valid time interval", () => {
    expect(built.validTimeInterval).toEqual({
      start: { date: "2026-12-26T00:00:00.000Z" },
      end: { date: "2027-01-03T23:59:59.000Z" },
    });
  });

  it("lists the visits so far", () => {
    const visits = built.textModulesData?.find((m) => m.id === "visits");
    expect(visits?.body).toBe("Stamp 1: 2026-12-26  ·  Stamp 2: 2026-12-27");
  });

  it("says so plainly when there are no stamps yet", () => {
    const fresh = buildLoyaltyObject(
      ISSUER,
      { ...subject, card: { ...subject.card, stamps: 0 }, approvedDates: [] },
      OPTIONS,
    );
    expect(fresh.textModulesData?.find((m) => m.id === "visits")?.body).toBe("No stamps yet.");
  });

  it.each([
    ["active", "ACTIVE"],
    ["completed", "COMPLETED"],
    ["expired", "EXPIRED"],
  ] as const)("maps a %s card to state %s", (status, state) => {
    expect(buildLoyaltyObject(ISSUER, { ...subject, card: { ...subject.card, status } }, OPTIONS).state).toBe(
      state,
    );
  });

  it("carries the disclaimer", () => {
    expect(built.textModulesData?.find((m) => m.id === "disclaimer")?.body).toBe(
      DEFAULT_DISCLAIMER,
    );
  });
});

describe("linksModuleData", () => {
  it("links back to the customer's web card in the documented LinksModuleData shape", () => {
    const built = buildLoyaltyObject(ISSUER, subject, OPTIONS);
    expect(built.linksModuleData).toEqual({
      uris: [
        {
          id: "web-card",
          uri: "https://looply.example.invalid/card/Zm9vYmFyYmF6cXV4",
          description: "View your card online",
        },
      ],
    });
  });

  it("does not double the slash when the base URL ends with one", () => {
    expect(webCardUrl("https://looply.example.invalid/", "abc")).toBe(
      "https://looply.example.invalid/card/abc",
    );
  });
});

describe("shortAccountName", () => {
  it("leaves a name that fits untouched", () => {
    expect(shortAccountName("Demo Alex")).toBe("Demo Alex");
    expect(shortAccountName("Exactly Twenty Chars")).toBe("Exactly Twenty Chars");
  });

  it("keeps the first names and shortens the surname to an initial", () => {
    expect(shortAccountName("Alexander Hamilton-Smythe")).toBe("Alexander H.");
    expect(shortAccountName("Christopher Alexander Montgomery")).toBe("Christopher M.");
  });

  it("drops middle names before cutting into the first name", () => {
    const short = shortAccountName("Maximilian Bartholomew Wolfeschlegel");
    expect(short).toBe("Maximilian W.");
    expect(short.length).toBeLessThanOrEqual(20);
  });

  it("never exceeds 20 characters, and only cuts a lone over-long word", () => {
    expect(shortAccountName("Supercalifragilisticexpialidocious")).toBe("Supercalifragilisti\u2026");
    expect(shortAccountName("Supercalifragilisticexpialidocious Smith")).toBe("Supercalifragilisti\u2026");
    for (const name of ["A".repeat(60), "Jo " + "B".repeat(40), "  Demo   Alex  "]) {
      expect(Array.from(shortAccountName(name)).length).toBeLessThanOrEqual(20);
    }
  });

  it("collapses stray whitespace", () => {
    expect(shortAccountName("  Demo   Alex  ")).toBe("Demo Alex");
  });

  it("does not split an emoji or accented letter in half", () => {
    const cut = shortAccountName("\u{1F600}".repeat(30));
    expect(Array.from(cut)).toHaveLength(20);
    expect(cut.endsWith("\u2026")).toBe(true);
  });

  it("is what the object carries as accountName", () => {
    const built = buildLoyaltyObject(ISSUER, { ...subject, customerName: "Alexander Hamilton-Smythe" }, OPTIONS);
    expect(built.accountName).toBe("Alexander H.");
  });
});

describe("containsAll", () => {
  it("ignores fields Google adds, and notices a changed value", () => {
    expect(containsAll({ a: 1, b: { c: 2, extra: true }, kind: "x" }, { a: 1, b: { c: 2 } })).toBe(true);
    expect(containsAll({ a: 1, b: { c: 3 } }, { a: 1, b: { c: 2 } })).toBe(false);
  });

  it("compares arrays by length and position", () => {
    expect(containsAll({ l: [{ id: "a", x: 1 }] }, { l: [{ id: "a" }] })).toBe(true);
    expect(containsAll({ l: [{ id: "a" }, { id: "b" }] }, { l: [{ id: "a" }] })).toBe(false);
    expect(containsAll({}, { l: [] })).toBe(false);
  });
});

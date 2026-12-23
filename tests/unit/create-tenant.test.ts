import { describe, expect, it } from "vitest";
import {
  checkSignUp,
  defaultStampLabels,
  isReservedSlug,
  nextFreeSlug,
  toSlug,
} from "@/domain/services/create-tenant";
import { DEFAULT_DISCLAIMER } from "@/domain/types";

const NOW = new Date("2026-12-21T12:00:00Z");

const good = {
  organisationName: "The Crown & Anchor",
  venueName: "High Street",
  managerName: "Demo Pat",
  managerEmail: "pat@example.invalid",
  stampCount: 6,
  timeZone: "Europe/London",
  sector: "general" as const,
  consent: true,
};

describe("toSlug", () => {
  it.each([
    ["The Crown & Anchor", "the-crown-anchor"],
    ["  Spaces   everywhere ", "spaces-everywhere"],
    ["Café Niçoise", "cafe-nicoise"],
    ["MERKUR Slots", "merkur-slots"],
    ["!!!", ""],
  ])("turns %s into %s", (input, expected) => {
    expect(toSlug(input)).toBe(expected);
  });

  it("never runs past a sensible length", () => {
    expect(toSlug("a".repeat(200)).length).toBeLessThanOrEqual(40);
  });
});

describe("reserved slugs", () => {
  it.each(["api", "dashboard", "signup", "card"])("keeps %s for the app", (slug) => {
    expect(isReservedSlug(slug)).toBe(true);
  });
  it("lets an ordinary name through", () => {
    expect(isReservedSlug("the-crown-anchor")).toBe(false);
  });
});

describe("nextFreeSlug", () => {
  it("uses the name when it is free", () => {
    expect(nextFreeSlug("the-crown", [])).toBe("the-crown");
  });
  it("steps around one that is taken", () => {
    expect(nextFreeSlug("the-crown", ["the-crown"])).toBe("the-crown-2");
    expect(nextFreeSlug("the-crown", ["the-crown", "the-crown-2"])).toBe("the-crown-3");
  });
});

describe("defaultStampLabels", () => {
  it("names the last one as the reward", () => {
    expect(defaultStampLabels(4)).toEqual(["Visit 1", "Visit 2", "Visit 3", "Reward"]);
  });
  it("gives exactly as many as asked for", () => {
    expect(defaultStampLabels(10)).toHaveLength(10);
  });
});

describe("checkSignUp", () => {
  it("accepts a complete sign-up and tidies the names", () => {
    const out = checkSignUp({ ...good, organisationName: "  The  Crown & Anchor " }, NOW);
    expect(out.valid).toBe(true);
    if (out.valid) {
      expect(out.plan.organisationName).toBe("The Crown & Anchor");
      expect(out.plan.organisationSlug).toBe("the-crown-anchor");
      expect(out.plan.venueSlug).toBe("high-street");
      expect(out.plan.managerEmail).toBe("pat@example.invalid");
    }
  });

  it("carries the sector through, because it decides whether rewards exist", () => {
    const out = checkSignUp({ ...good, sector: "gambling_betting" }, NOW);
    expect(out.valid).toBe(true);
    if (out.valid) expect(out.plan.sector).toBe("gambling_betting");
  });

  it("keeps the venue's own time zone, because the day boundary depends on it", () => {
    const out = checkSignUp({ ...good, timeZone: "Asia/Kolkata" }, NOW);
    expect(out.valid).toBe(true);
    if (out.valid) expect(out.plan.timeZone).toBe("Asia/Kolkata");
  });

  it("refuses an unknown zone rather than quietly using London's day", () => {
    expect(checkSignUp({ ...good, timeZone: "GMT+5" }, NOW)).toMatchObject({
      valid: false,
      field: "timeZone",
    });
  });

  it("starts a new tenant on the conservative disclaimer", () => {
    const out = checkSignUp(good, NOW);
    expect(out.valid).toBe(true);
    if (out.valid) expect(out.plan.disclaimer).toBe(DEFAULT_DISCLAIMER);
  });

  it("gives the campaign a window that is already open", () => {
    const out = checkSignUp(good, NOW);
    expect(out.valid).toBe(true);
    if (out.valid) {
      expect(out.plan.startsAt.getTime()).toBeLessThanOrEqual(NOW.getTime());
      expect(out.plan.endsAt.getTime()).toBeGreaterThan(NOW.getTime());
    }
  });

  it("lowercases an email typed in capitals", () => {
    const out = checkSignUp({ ...good, managerEmail: "PAT@Example.Invalid" }, NOW);
    expect(out.valid).toBe(true);
    if (out.valid) expect(out.plan.managerEmail).toBe("pat@example.invalid");
  });

  it.each([
    ["organisationName", { organisationName: "A" }],
    ["venueName", { venueName: "" }],
    ["managerName", { managerName: " " }],
    ["managerEmail", { managerEmail: "not-an-email" }],
    ["stampCount", { stampCount: 0 }],
    ["timeZone", { timeZone: "Nowhere/Nothing" }],
    ["sector", { sector: "casino" as unknown as "general" }],
    ["consent", { consent: false }],
  ] as const)("refuses a bad %s", (field, override) => {
    expect(checkSignUp({ ...good, ...override }, NOW)).toMatchObject({ valid: false, field });
  });

  it("refuses a business name that would take one of the app's own addresses", () => {
    expect(checkSignUp({ ...good, organisationName: "Dashboard" }, NOW)).toMatchObject({
      valid: false,
      field: "organisationName",
    });
  });

  it("refuses a name that leaves nothing to make an address from", () => {
    expect(checkSignUp({ ...good, venueName: "!!!!" }, NOW)).toMatchObject({
      valid: false,
      field: "venueName",
    });
  });
});

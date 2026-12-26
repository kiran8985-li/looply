/**
 * Who may look across tenants, and what the overview says about each.
 */

import { describe, expect, it } from "vitest";
import {
  isPlatformAdmin,
  parseAdminEmails,
  matchesSearch,
  platformTotals,
  sortForOperator,
  tenantHealth,
  type TenantSummary,
} from "@/domain/platform-admin";

const NOW = new Date("2026-12-26T12:00:00Z");

function tenant(over: Partial<TenantSummary> = {}): TenantSummary {
  return {
    organisationId: "org-1",
    organisationName: "Chintu Coffee",
    sector: "general",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    venues: 1,
    staff: 3,
    cards: 40,
    recentStamps: 25,
    campaignEndsAt: new Date("2027-06-01T00:00:00Z"),
    campaignName: "Winter card",
    ...over,
  };
}

describe("parseAdminEmails", () => {
  it("reads a comma-separated list", () => {
    expect(parseAdminEmails("a@x.example, b@y.example")).toEqual(["a@x.example", "b@y.example"]);
  });

  it("lower-cases and trims, because a human types this into a hosting dashboard", () => {
    expect(parseAdminEmails("  Owner@Example.COM ")).toEqual(["owner@example.com"]);
  });

  it("is empty when the variable is unset, which means nobody", () => {
    // The dangerous mistake is an admin nobody meant to create.
    expect(parseAdminEmails(undefined)).toEqual([]);
    expect(parseAdminEmails("")).toEqual([]);
    expect(parseAdminEmails("   ")).toEqual([]);
  });

  it("drops entries that are not addresses", () => {
    expect(parseAdminEmails("everyone, a@x.example, *")).toEqual(["a@x.example"]);
  });
});

describe("isPlatformAdmin", () => {
  const admins = parseAdminEmails("owner@example.com");

  it("recognises the admin, whatever the case", () => {
    expect(isPlatformAdmin("Owner@Example.com", admins)).toBe(true);
    expect(isPlatformAdmin(" owner@example.com ", admins)).toBe(true);
  });

  it("refuses everybody else", () => {
    expect(isPlatformAdmin("manager@venue.example", admins)).toBe(false);
  });

  it("refuses a near miss rather than being helpful about it", () => {
    expect(isPlatformAdmin("owner@example.com.evil.example", admins)).toBe(false);
    expect(isPlatformAdmin("owner@example.co", admins)).toBe(false);
    expect(isPlatformAdmin("xowner@example.com", admins)).toBe(false);
  });

  it("refuses nobody-in-particular", () => {
    expect(isPlatformAdmin(null, admins)).toBe(false);
    expect(isPlatformAdmin("", admins)).toBe(false);
    expect(isPlatformAdmin("   ", admins)).toBe(false);
  });

  it("refuses everyone when no admins are configured", () => {
    expect(isPlatformAdmin("owner@example.com", [])).toBe(false);
  });
});

describe("tenantHealth", () => {
  it("is happy with a running card that is being used", () => {
    expect(tenantHealth(tenant(), NOW)).toMatchObject({ state: "running" });
  });

  it("flags a tenant that never set a card up", () => {
    expect(tenantHealth(tenant({ campaignEndsAt: null }), NOW)).toMatchObject({
      state: "attention",
    });
  });

  it("flags a card that has ended, because customers are being turned away", () => {
    const ended = tenant({ campaignEndsAt: new Date("2026-06-01T00:00:00Z") });
    const health = tenantHealth(ended, NOW);
    expect(health.state).toBe("attention");
    expect(health.note).toMatch(/finished/i);
  });

  it("flags a running card nobody has signed up to", () => {
    expect(tenantHealth(tenant({ cards: 0 }), NOW)).toMatchObject({ state: "attention" });
  });

  it("flags a month of silence", () => {
    expect(tenantHealth(tenant({ recentStamps: 0 }), NOW)).toMatchObject({ state: "attention" });
  });

  it("says the stamp count when all is well, so the row is worth reading", () => {
    expect(tenantHealth(tenant({ recentStamps: 25 }), NOW).note).toMatch(/25 stamps/);
  });
});

describe("sortForOperator", () => {
  it("puts the ones needing a word first", () => {
    // The only reason to open the page.
    const fine = tenant({ organisationName: "Fine", recentStamps: 99 });
    const stuck = tenant({ organisationName: "Stuck", campaignEndsAt: null });
    expect(sortForOperator([fine, stuck], NOW).map((row) => row.organisationName)).toEqual([
      "Stuck",
      "Fine",
    ]);
  });

  it("then the busiest, because those are the business", () => {
    const quiet = tenant({ organisationName: "Quiet", recentStamps: 2 });
    const busy = tenant({ organisationName: "Busy", recentStamps: 400 });
    expect(sortForOperator([quiet, busy], NOW).map((row) => row.organisationName)).toEqual([
      "Busy",
      "Quiet",
    ]);
  });

  it("falls back to the name, so the list does not shuffle between refreshes", () => {
    const b = tenant({ organisationName: "Beta", recentStamps: 5 });
    const a = tenant({ organisationName: "Alpha", recentStamps: 5 });
    expect(sortForOperator([b, a], NOW).map((row) => row.organisationName)).toEqual([
      "Alpha",
      "Beta",
    ]);
  });

  it("does not change the array it was given", () => {
    const rows = [tenant({ organisationName: "B" }), tenant({ organisationName: "A" })];
    sortForOperator(rows, NOW);
    expect(rows.map((row) => row.organisationName)).toEqual(["B", "A"]);
  });
});

describe("matchesSearch", () => {
  it("finds a business by part of its name, whatever the case", () => {
    expect(matchesSearch(tenant({ organisationName: "Chintu Coffee" }), "chintu")).toBe(true);
    expect(matchesSearch(tenant({ organisationName: "Chintu Coffee" }), "COFFEE")).toBe(true);
  });

  it("keeps everything when nothing is typed", () => {
    expect(matchesSearch(tenant(), "")).toBe(true);
    expect(matchesSearch(tenant(), "   ")).toBe(true);
  });

  it("excludes what does not match", () => {
    expect(matchesSearch(tenant({ organisationName: "Chintu Coffee" }), "bakery")).toBe(false);
  });
});

describe("platformTotals", () => {
  it("adds up what there is", () => {
    const totals = platformTotals([tenant(), tenant({ venues: 2, cards: 10, recentStamps: 5 })], NOW);
    expect(totals).toMatchObject({ tenants: 2, venues: 3, cards: 50, recentStamps: 30 });
  });

  it("counts those needing attention with the same rule the rows use", () => {
    // So the number at the top can never disagree with the badges underneath it.
    const totals = platformTotals(
      [tenant(), tenant({ recentStamps: 0 }), tenant({ campaignEndsAt: null })],
      NOW,
    );
    expect(totals.needingAttention).toBe(2);
  });

  it("copes with no tenants at all", () => {
    expect(platformTotals([], NOW)).toMatchObject({ tenants: 0, needingAttention: 0 });
  });
});

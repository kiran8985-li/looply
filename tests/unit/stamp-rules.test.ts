import { describe, expect, it } from "vitest";
import {
  PENDING_VISIT_MINUTES,
  cardStatusFor,
  evaluateApproval,
  evaluateVoid,
  stampsLabel,
  stampsRemaining,
} from "@/domain/stamp-rules";
import type { Campaign, Card } from "@/domain/types";

const FESTIVE: Campaign = {
  id: "campaign-1",
  name: "Festive",
  startsAt: new Date("2026-12-26T00:00:00Z"),
  endsAt: new Date("2027-01-03T23:59:59Z"),
  stampCount: 6,
  stampLabels: ["£5 Cash Match", "Stamp only", "£5 Cash Match", "Stamp only", "£10 Cash Match", "£20 Cash Match"],
  rewardLabel: null,
  rewardExpiryDays: null,
};

const card = (over: Partial<Card> = {}): Card => ({
  id: "card-1",
  publicCode: "WEL-0001",
  status: "active",
  stamps: 0,
  ...over,
});

const DURING = new Date("2026-12-28T12:00:00Z");
const LONDON = "Europe/London";

/** A visit that has just been made, so it has not gone stale. */
const freshVisit = (status: "pending" | "approved" | "rejected" | "voided" = "pending") => ({
  status,
  requestedAt: DURING,
});

describe("evaluateApproval", () => {
  it("approves the first stamp during the campaign", () => {
    const outcome = evaluateApproval({
      card: card(),
      campaign: FESTIVE,
      visit: freshVisit(),
      approvedDates: [],
      timeZone: LONDON,
      now: DURING,
    });
    expect(outcome).toEqual({
      allowed: true,
      stamps: 1,
      cardStatus: "active",
      approvedDate: "2026-12-28",
      completesCard: false,
      changeMessage: "Stamp 1 recorded",
    });
  });

  it("refuses a visit that is not pending (rule 1, no double decision)", () => {
    for (const status of ["approved", "rejected", "voided"] as const) {
      const outcome = evaluateApproval({
        card: card(),
        campaign: FESTIVE,
        visit: freshVisit(status),
        approvedDates: [],
        timeZone: LONDON,
        now: DURING,
      });
      expect(outcome).toMatchObject({ allowed: false, code: "visit_not_pending" });
    }
  });

  it("refuses a second stamp on the same London day (rule 2)", () => {
    const outcome = evaluateApproval({
      card: card({ stamps: 1 }),
      campaign: FESTIVE,
      visit: freshVisit(),
      approvedDates: ["2026-12-28"],
      timeZone: LONDON,
      now: DURING,
    });
    expect(outcome).toMatchObject({ allowed: false, code: "already_stamped_today" });
  });

  it("allows the next stamp the following London day", () => {
    const outcome = evaluateApproval({
      card: card({ stamps: 1 }),
      campaign: FESTIVE,
      visit: { status: "pending", requestedAt: new Date("2026-12-29T00:00:00Z") },
      approvedDates: ["2026-12-28"],
      timeZone: LONDON,
      now: new Date("2026-12-29T00:05:00Z"),
    });
    expect(outcome).toMatchObject({ allowed: true, stamps: 2, approvedDate: "2026-12-29" });
  });

  it("treats a late-evening summer approval as the next London day", () => {
    const summer: Campaign = {
      ...FESTIVE,
      startsAt: new Date("2026-06-01T00:00:00Z"),
      endsAt: new Date("2026-08-01T00:00:00Z"),
    };
    const outcome = evaluateApproval({
      card: card({ stamps: 1 }),
      campaign: summer,
      visit: { status: "pending", requestedAt: new Date("2026-07-01T23:29:00Z") },
      approvedDates: ["2026-07-01"],
      timeZone: LONDON,
      now: new Date("2026-07-01T23:30:00Z"), // 2 July in London
    });
    expect(outcome).toMatchObject({ allowed: true, approvedDate: "2026-07-02" });
  });

  it("completes the card on the sixth stamp and never goes past it (rule 3)", () => {
    const sixth = evaluateApproval({
      card: card({ stamps: 5 }),
      campaign: FESTIVE,
      visit: freshVisit(),
      approvedDates: [],
      timeZone: LONDON,
      now: DURING,
    });
    expect(sixth).toMatchObject({ allowed: true, stamps: 6, cardStatus: "completed", completesCard: true });

    const seventh = evaluateApproval({
      card: card({ stamps: 6, status: "completed" }),
      campaign: FESTIVE,
      visit: freshVisit(),
      approvedDates: [],
      timeZone: LONDON,
      now: DURING,
    });
    expect(seventh).toMatchObject({ allowed: false, code: "card_full" });
  });

  it("refuses approvals outside the campaign window (rule 4)", () => {
    const before = evaluateApproval({
      card: card(),
      campaign: FESTIVE,
      visit: { status: "pending", requestedAt: new Date("2026-12-25T23:59:00Z") },
      approvedDates: [],
      timeZone: LONDON,
      now: new Date("2026-12-25T23:59:59Z"),
    });
    expect(before).toMatchObject({ allowed: false, code: "campaign_not_started" });

    const after = evaluateApproval({
      card: card(),
      campaign: FESTIVE,
      visit: { status: "pending", requestedAt: new Date("2027-01-04T00:00:00Z") },
      approvedDates: [],
      timeZone: LONDON,
      now: new Date("2027-01-04T00:00:01Z"),
    });
    expect(after).toMatchObject({ allowed: false, code: "campaign_ended" });
  });

  it("approves on the first and last instant of the window", () => {
    expect(
      evaluateApproval({
        card: card(),
        campaign: FESTIVE,
        visit: { status: "pending", requestedAt: FESTIVE.startsAt },
        approvedDates: [],
        timeZone: LONDON,
        now: FESTIVE.startsAt,
      }),
    ).toMatchObject({ allowed: true });
    expect(
      evaluateApproval({
        card: card(),
        campaign: FESTIVE,
        visit: { status: "pending", requestedAt: FESTIVE.endsAt },
        approvedDates: [],
        timeZone: LONDON,
        now: FESTIVE.endsAt,
      }),
    ).toMatchObject({ allowed: true });
  });

  it("refuses an expired card", () => {
    const outcome = evaluateApproval({
      card: card({ status: "expired" }),
      campaign: FESTIVE,
      visit: freshVisit(),
      approvedDates: [],
      timeZone: LONDON,
      now: DURING,
    });
    expect(outcome).toMatchObject({ allowed: false, code: "card_not_active" });
  });

  it("gives every refusal a message staff can read out", () => {
    const outcome = evaluateApproval({
      card: card({ stamps: 6 }),
      campaign: FESTIVE,
      visit: freshVisit(),
      approvedDates: [],
      timeZone: LONDON,
      now: DURING,
    });
    expect(outcome.allowed).toBe(false);
    if (!outcome.allowed) expect(outcome.message.length).toBeGreaterThan(10);
  });
});

describe("a check-in goes stale (rule: a tap is a claim to be at the counter now)", () => {
  const minutesAgo = (n: number) => new Date(DURING.getTime() - n * 60_000);

  it("approves one made a few minutes ago", () => {
    expect(
      evaluateApproval({
        card: card(),
        campaign: FESTIVE,
        visit: { status: "pending", requestedAt: minutesAgo(5) },
        approvedDates: [],
        timeZone: LONDON,
        now: DURING,
      }),
    ).toMatchObject({ allowed: true });
  });

  it("refuses one made hours ago, so it cannot be approved that evening", () => {
    const outcome = evaluateApproval({
      card: card(),
      campaign: FESTIVE,
      visit: { status: "pending", requestedAt: minutesAgo(11 * 60) },
      approvedDates: [],
      timeZone: LONDON,
      now: DURING,
    });
    expect(outcome).toMatchObject({ allowed: false, code: "visit_expired" });
    if (!outcome.allowed) expect(outcome.message).toMatch(/tap the tag again/i);
  });

  it("holds right up to the limit and refuses just past it", () => {
    const at = (n: number) =>
      evaluateApproval({
        card: card(),
        campaign: FESTIVE,
        visit: { status: "pending", requestedAt: minutesAgo(n) },
        approvedDates: [],
        timeZone: LONDON,
        now: DURING,
      });
    expect(at(PENDING_VISIT_MINUTES)).toMatchObject({ allowed: true });
    expect(at(PENDING_VISIT_MINUTES + 1)).toMatchObject({ allowed: false, code: "visit_expired" });
  });

  it("says the campaign has ended rather than blaming the age, when both are true", () => {
    expect(
      evaluateApproval({
        card: card(),
        campaign: FESTIVE,
        visit: { status: "pending", requestedAt: new Date("2026-12-28T12:00:00Z") },
        approvedDates: [],
        timeZone: LONDON,
        now: new Date("2027-02-01T12:00:00Z"),
      }),
    ).toMatchObject({ allowed: false, code: "campaign_ended" });
  });
});

describe("the calendar day belongs to the venue, not to London", () => {
  const summer = {
    ...FESTIVE,
    startsAt: new Date("2026-06-01T00:00:00Z"),
    endsAt: new Date("2026-08-01T00:00:00Z"),
  };

  /**
   * 21:30 UTC is still the 28th in London but already the 29th in Kolkata. A venue there
   * stamping its own day must be allowed a stamp a London-measured venue would refuse.
   */
  it("gives a venue abroad its own day boundary", () => {
    const now = new Date("2026-06-28T21:30:00Z");
    const shared = {
      card: card({ stamps: 1 }),
      campaign: summer,
      visit: { status: "pending" as const, requestedAt: now },
      approvedDates: ["2026-06-28"],
      now,
    };
    expect(evaluateApproval({ ...shared, timeZone: "Europe/London" })).toMatchObject({
      allowed: false,
      code: "already_stamped_today",
    });
    expect(evaluateApproval({ ...shared, timeZone: "Asia/Kolkata" })).toMatchObject({
      allowed: true,
      approvedDate: "2026-06-29",
    });
  });

  it("writes the venue's date on the approval, not the UTC one", () => {
    const now = new Date("2026-06-29T03:30:00Z"); // still the 28th in New York
    const outcome = evaluateApproval({
      card: card(),
      campaign: summer,
      visit: { status: "pending", requestedAt: now },
      approvedDates: [],
      timeZone: "America/New_York",
      now,
    });
    expect(outcome).toMatchObject({ allowed: true, approvedDate: "2026-06-28" });
  });

  it("falls back to the default zone rather than failing to stamp", () => {
    expect(
      evaluateApproval({
        card: card(),
        campaign: FESTIVE,
        visit: { status: "pending", requestedAt: DURING },
        approvedDates: [],
        timeZone: "Nowhere/Nothing",
        now: DURING,
      }),
    ).toMatchObject({ allowed: true, approvedDate: "2026-12-28" });
  });
});

describe("cardStatusFor", () => {
  it("is active during the campaign", () => {
    expect(cardStatusFor({ stamps: 2 }, FESTIVE, DURING)).toBe("active");
  });
  it("is expired after the campaign if not full", () => {
    expect(cardStatusFor({ stamps: 2 }, FESTIVE, new Date("2027-01-05T00:00:00Z"))).toBe("expired");
  });
  it("stays completed after the campaign if full", () => {
    expect(cardStatusFor({ stamps: 6 }, FESTIVE, new Date("2027-01-05T00:00:00Z"))).toBe("completed");
  });
});

describe("evaluateVoid", () => {
  const base = { reason: "Stamped the wrong card", visit: { status: "approved" } as const, card: card({ stamps: 3 }), campaign: FESTIVE, now: DURING };

  it("lets a manager void a stamp with a reason (rule 6)", () => {
    expect(evaluateVoid({ ...base, role: "manager" })).toEqual({ allowed: true, stamps: 2, cardStatus: "active" });
  });
  it("refuses staff", () => {
    expect(evaluateVoid({ ...base, role: "staff" })).toMatchObject({ allowed: false, code: "not_a_manager" });
  });
  it("refuses a blank reason", () => {
    expect(evaluateVoid({ ...base, role: "manager", reason: "   " })).toMatchObject({ allowed: false, code: "reason_required" });
  });
  it("refuses a visit that was never approved", () => {
    expect(evaluateVoid({ ...base, role: "manager", visit: { status: "pending" } })).toMatchObject({ allowed: false, code: "visit_not_approved" });
  });
  it("never goes below zero stamps", () => {
    expect(evaluateVoid({ ...base, role: "manager", card: card({ stamps: 0 }) })).toMatchObject({ allowed: true, stamps: 0 });
  });
  it("reopens a completed card when a stamp is voided", () => {
    expect(evaluateVoid({ ...base, role: "manager", card: card({ stamps: 6, status: "completed" }) })).toMatchObject({ stamps: 5, cardStatus: "active" });
  });
});

describe("display helpers", () => {
  it("counts what is left", () => {
    expect(stampsRemaining({ stamps: 2 }, FESTIVE)).toBe(4);
    expect(stampsRemaining({ stamps: 9 }, FESTIVE)).toBe(0);
  });
  it("labels stamps as n / 6", () => {
    expect(stampsLabel({ stamps: 2 }, FESTIVE)).toBe("2 / 6");
  });
});

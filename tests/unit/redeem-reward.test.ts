import { describe, expect, it } from "vitest";
import {
  SECTOR_REFUSAL,
  evaluateRedemption,
  rewardExpiresAt,
  rewardState,
  sectorAllowsRewards,
} from "@/domain/services/redeem-reward";
import type { Campaign } from "@/domain/types";

const NOW = new Date("2026-12-28T12:00:00Z");
const LONDON = "Europe/London";

const campaign: Campaign = {
  id: "c1",
  name: "Loyalty card",
  startsAt: new Date("2026-12-01T00:00:00Z"),
  endsAt: new Date("2027-12-01T00:00:00Z"),
  stampCount: 6,
  stampLabels: ["a", "b", "c", "d", "e", "f"],
  rewardLabel: "A free coffee",
  rewardExpiryDays: 90,
};

const fullCard = { stamps: 6, status: "completed" as const };
const completedAt = new Date("2026-12-27T18:00:00Z");

const base = {
  sector: "general" as const,
  card: fullCard,
  completedAt,
  alreadyRedeemed: false,
  campaign,
  now: NOW,
};

describe("a betting or gambling tenant cannot redeem at all", () => {
  it("refuses, whatever else is true", () => {
    const outcome = evaluateRedemption({ ...base, sector: "gambling_betting" });
    expect(outcome).toMatchObject({ allowed: false, code: "sector_forbids" });
    if (!outcome.allowed) expect(outcome.message).toBe(SECTOR_REFUSAL);
  });

  it("refuses before any other check, so a full card changes nothing", () => {
    expect(
      evaluateRedemption({
        ...base,
        sector: "gambling_betting",
        card: { stamps: 6, status: "completed" },
        campaign: { ...campaign, rewardLabel: "A free spin" },
      }),
    ).toMatchObject({ allowed: false, code: "sector_forbids" });
  });

  it("shows no reward on such a tenant's card at all", () => {
    expect(
      rewardState({
        sector: "gambling_betting",
        card: fullCard,
        completedAt,
        alreadyRedeemed: false,
        campaign,
        timeZone: LONDON,
        now: NOW,
      }),
    ).toEqual({ state: "none" });
  });

  it("names the two sectors plainly", () => {
    expect(sectorAllowsRewards("general")).toBe(true);
    expect(sectorAllowsRewards("gambling_betting")).toBe(false);
  });
});

describe("evaluateRedemption", () => {
  it("hands over the reward and empties the card for the next one", () => {
    expect(evaluateRedemption(base)).toEqual({
      allowed: true,
      rewardLabel: "A free coffee",
      stampsUsed: 6,
      completedAt,
      stampsAfter: 0,
    });
  });

  it("refuses a card that is not full", () => {
    expect(
      evaluateRedemption({ ...base, card: { stamps: 5, status: "active" }, completedAt: null }),
    ).toMatchObject({ allowed: false, code: "card_not_full" });
  });

  it("refuses a second reward for the same completion", () => {
    expect(evaluateRedemption({ ...base, alreadyRedeemed: true })).toMatchObject({
      allowed: false,
      code: "already_redeemed",
    });
  });

  it("refuses when the campaign offers nothing", () => {
    expect(
      evaluateRedemption({ ...base, campaign: { ...campaign, rewardLabel: null } }),
    ).toMatchObject({ allowed: false, code: "no_reward_configured" });
    expect(
      evaluateRedemption({ ...base, campaign: { ...campaign, rewardLabel: "   " } }),
    ).toMatchObject({ allowed: false, code: "no_reward_configured" });
  });

  it("refuses once the reward has lapsed", () => {
    expect(
      evaluateRedemption({ ...base, now: new Date("2027-04-01T12:00:00Z") }),
    ).toMatchObject({ allowed: false, code: "reward_expired" });
  });

  it("allows it on the last day before it lapses", () => {
    const lapsesAt = rewardExpiresAt(campaign, completedAt);
    expect(lapsesAt).not.toBeNull();
    expect(
      evaluateRedemption({ ...base, now: new Date(lapsesAt!.getTime() - 1000) }),
    ).toMatchObject({ allowed: true });
    expect(
      evaluateRedemption({ ...base, now: new Date(lapsesAt!.getTime() + 1000) }),
    ).toMatchObject({ allowed: false, code: "reward_expired" });
  });

  it("never lapses when the campaign sets no expiry", () => {
    expect(rewardExpiresAt({ ...campaign, rewardExpiryDays: null }, completedAt)).toBeNull();
    expect(
      evaluateRedemption({
        ...base,
        campaign: { ...campaign, rewardExpiryDays: null },
        now: new Date("2030-01-01T00:00:00Z"),
      }),
    ).toMatchObject({ allowed: true });
  });
});

describe("rewardState", () => {
  const stateFor = (over: Partial<Parameters<typeof rewardState>[0]> = {}) =>
    rewardState({
      sector: "general",
      card: fullCard,
      completedAt,
      alreadyRedeemed: false,
      campaign,
      timeZone: LONDON,
      now: NOW,
      ...over,
    });

  it("counts down while the customer is collecting", () => {
    expect(stateFor({ card: { stamps: 2 }, completedAt: null })).toEqual({
      state: "collecting",
      remaining: 4,
    });
  });

  it("says the reward is ready, and when it lapses", () => {
    expect(stateFor()).toEqual({
      state: "ready",
      rewardLabel: "A free coffee",
      lapsesOn: "2027-03-27",
    });
  });

  it("gives no lapse date when there is no expiry", () => {
    expect(stateFor({ campaign: { ...campaign, rewardExpiryDays: null } })).toMatchObject({
      state: "ready",
      lapsesOn: null,
    });
  });

  it("says so when it has lapsed", () => {
    expect(stateFor({ now: new Date("2027-06-01T00:00:00Z") })).toEqual({
      state: "lapsed",
      rewardLabel: "A free coffee",
    });
  });

  it("goes back to collecting once it has been handed over", () => {
    expect(stateFor({ alreadyRedeemed: true, card: { stamps: 0 } })).toEqual({
      state: "collecting",
      remaining: 6,
    });
  });

  it("shows nothing where the campaign offers nothing", () => {
    expect(stateFor({ campaign: { ...campaign, rewardLabel: null } })).toEqual({ state: "none" });
  });
});

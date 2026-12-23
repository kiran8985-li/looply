import { describe, expect, it } from "vitest";
import { campaignPhase, isWithinCampaign, stampLabelsFor } from "@/domain/campaign";
import type { Campaign } from "@/domain/types";

const FESTIVE: Campaign = {
  id: "c",
  name: "Festive",
  startsAt: new Date("2026-12-26T00:00:00Z"),
  endsAt: new Date("2027-01-03T23:59:59Z"),
  stampCount: 6,
  stampLabels: ["£5 Cash Match", "Stamp only", "£5 Cash Match", "Stamp only", "£10 Cash Match", "£20 Cash Match"],
  rewardLabel: null,
  rewardExpiryDays: null,
};

describe("campaignPhase", () => {
  it.each([
    ["2026-12-01T00:00:00Z", "before"],
    ["2026-12-26T00:00:00Z", "running"],
    ["2026-12-30T12:00:00Z", "running"],
    ["2027-01-03T23:59:59Z", "running"],
    ["2027-01-04T00:00:00Z", "ended"],
  ] as const)("at %s is %s", (at, phase) => {
    expect(campaignPhase(FESTIVE, new Date(at))).toBe(phase);
  });

  it("agrees with isWithinCampaign", () => {
    expect(isWithinCampaign(FESTIVE, new Date("2026-12-28T00:00:00Z"))).toBe(true);
    expect(isWithinCampaign(FESTIVE, new Date("2027-02-01T00:00:00Z"))).toBe(false);
  });
});

describe("stampLabelsFor", () => {
  it("returns exactly stampCount labels", () => {
    expect(stampLabelsFor(FESTIVE)).toHaveLength(6);
    expect(stampLabelsFor(FESTIVE)[4]).toBe("£10 Cash Match");
  });
  it("fills gaps if the labels are edited badly", () => {
    expect(stampLabelsFor({ ...FESTIVE, stampLabels: ["One"] })).toEqual([
      "One", "Stamp 2", "Stamp 3", "Stamp 4", "Stamp 5", "Stamp 6",
    ]);
  });
});

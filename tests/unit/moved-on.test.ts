import { describe, expect, it } from "vitest";
import { movedOnFrom } from "@/domain/moved-on";

const base = {
  cardCampaignId: "old-campaign",
  current: { id: "new-campaign", name: "Spring card" },
  currentPhase: "running" as const,
  venueSlug: "main-street",
};

describe("movedOnFrom", () => {
  it("offers the running card to someone holding last year's", () => {
    // The journey the whole product is for: somebody who collected before and came back.
    expect(movedOnFrom(base)).toEqual({
      moved: true,
      campaignName: "Spring card",
      joinPath: "/join/main-street",
    });
  });

  it("says nothing when they are already on the current card", () => {
    expect(movedOnFrom({ ...base, cardCampaignId: "new-campaign" })).toEqual({ moved: false });
  });

  it("does not send them to a card that has not opened yet", () => {
    expect(movedOnFrom({ ...base, currentPhase: "before" })).toEqual({ moved: false });
  });

  it("does not offer a card that has also ended", () => {
    // No better than the one in their hand.
    expect(movedOnFrom({ ...base, currentPhase: "ended" })).toEqual({ moved: false });
  });

  it("says nothing when the venue has no campaign at all", () => {
    expect(movedOnFrom({ ...base, current: null })).toEqual({ moved: false });
  });

  it("points at the venue they are standing in", () => {
    const result = movedOnFrom({ ...base, venueSlug: "second-branch" });
    expect(result).toMatchObject({ joinPath: "/join/second-branch" });
  });
});

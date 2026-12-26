/**
 * Running one card after another.
 *
 * The bug these cover: a venue's card had an end date and no successor, so when it finished
 * every customer saw "this card has finished" for ever.
 */

import { describe, expect, it } from "vitest";
import { checkNewCampaign, pickCurrentCampaign } from "@/domain/services/next-campaign";
import type { Campaign } from "@/domain/types";

const NOW = new Date("2026-06-15T12:00:00Z");

function campaign(over: Partial<Campaign> & { id: string }): Campaign {
  return {
    name: over.id,
    startsAt: new Date("2026-01-01T00:00:00Z"),
    endsAt: new Date("2026-12-31T00:00:00Z"),
    stampCount: 6,
    stampLabels: [],
    rewardLabel: null,
    rewardExpiryDays: null,
    venueId: "venue-1",
    ...over,
  } as Campaign;
}

const ended = campaign({
  id: "ended",
  startsAt: new Date("2026-01-01T00:00:00Z"),
  endsAt: new Date("2026-03-01T00:00:00Z"),
});
const running = campaign({
  id: "running",
  startsAt: new Date("2026-04-01T00:00:00Z"),
  endsAt: new Date("2026-09-01T00:00:00Z"),
});
const upcoming = campaign({
  id: "upcoming",
  startsAt: new Date("2026-10-01T00:00:00Z"),
  endsAt: new Date("2027-03-01T00:00:00Z"),
});

describe("pickCurrentCampaign", () => {
  it("picks the one running now", () => {
    expect(pickCurrentCampaign([ended, running, upcoming], NOW)?.id).toBe("running");
  });

  it("does not let a campaign scheduled for later take over the counter", () => {
    // The bug that made scheduling dangerous: "newest by start date" meant saving next
    // quarter's card told today's customers the card had not opened yet.
    expect(pickCurrentCampaign([running, upcoming], NOW)?.id).toBe("running");
  });

  it("shows what is coming when the venue is between cards", () => {
    expect(pickCurrentCampaign([ended, upcoming], NOW)?.id).toBe("upcoming");
  });

  it("falls back to the one that ended most recently", () => {
    // A customer holding an old card should still get a page that explains itself.
    const older = campaign({
      id: "older",
      startsAt: new Date("2025-01-01T00:00:00Z"),
      endsAt: new Date("2025-06-01T00:00:00Z"),
    });
    expect(pickCurrentCampaign([older, ended], NOW)?.id).toBe("ended");
  });

  it("answers null for a venue with no campaigns at all", () => {
    expect(pickCurrentCampaign([], NOW)).toBeNull();
  });

  it("does not care what order they arrive in", () => {
    expect(pickCurrentCampaign([upcoming, ended, running], NOW)?.id).toBe("running");
    expect(pickCurrentCampaign([running, ended, upcoming], NOW)?.id).toBe("running");
  });
});

describe("checkNewCampaign", () => {
  const good = {
    name: "Winter card",
    startsAt: "2026-10-01T00:00:00Z",
    endsAt: "2027-03-01T00:00:00Z",
    stampCount: 6,
    rewardLabel: "A free coffee",
  };
  const context = { existing: [running], now: NOW, sectorAllowsRewards: true };

  it("accepts a card that starts after the current one ends", () => {
    const result = checkNewCampaign(good, context);
    expect(result).toMatchObject({ ok: true });
    if (result.ok) expect(result.value.rewardLabel).toBe("A free coffee");
  });

  it("refuses one that overlaps, and says what it clashes with", () => {
    // Two cards at once has no answer at the counter: which one is the customer collecting on?
    const result = checkNewCampaign({ ...good, startsAt: "2026-08-01T00:00:00Z" }, context);
    expect(result).toMatchObject({ ok: false, field: "startsAt" });
    if (!result.ok) expect(result.message).toMatch(/running/);
  });

  it("refuses an overlap that merely straddles the current card", () => {
    const result = checkNewCampaign(
      { ...good, startsAt: "2026-01-01T00:00:00Z", endsAt: "2027-01-01T00:00:00Z" },
      context,
    );
    expect(result).toMatchObject({ ok: false });
  });

  it("allows a card starting the moment the last one ends", () => {
    const result = checkNewCampaign(
      { ...good, startsAt: "2026-09-01T00:00:00Z", endsAt: "2027-01-01T00:00:00Z" },
      context,
    );
    expect(result).toMatchObject({ ok: true });
  });

  it("refuses a reward for a betting or gambling venue", () => {
    const result = checkNewCampaign(good, { ...context, sectorAllowsRewards: false });
    expect(result).toMatchObject({ ok: false, field: "rewardLabel" });
  });

  it("allows a gambling venue a card with no reward, which is the only kind", () => {
    const result = checkNewCampaign(
      { ...good, rewardLabel: "   " },
      { ...context, sectorAllowsRewards: false },
    );
    expect(result).toMatchObject({ ok: true });
    if (result.ok) expect(result.value.rewardLabel).toBeNull();
  });

  it("refuses an end before the start", () => {
    expect(
      checkNewCampaign({ ...good, endsAt: "2026-09-30T00:00:00Z" }, context),
    ).toMatchObject({ ok: false, field: "endsAt" });
  });

  it("refuses a silly stamp count", () => {
    for (const count of [0, 21, 1.5]) {
      expect(checkNewCampaign({ ...good, stampCount: count }, context)).toMatchObject({
        ok: false,
        field: "stampCount",
      });
    }
  });

  it("refuses a nameless card and tidies a messy name", () => {
    expect(checkNewCampaign({ ...good, name: " " }, context)).toMatchObject({ ok: false });
    const tidy = checkNewCampaign({ ...good, name: "  Winter   card " }, context);
    if (tidy.ok) expect(tidy.value.name).toBe("Winter card");
  });

  it("lets the very first card be created when there is nothing to clash with", () => {
    expect(checkNewCampaign(good, { ...context, existing: [] })).toMatchObject({ ok: true });
  });
});

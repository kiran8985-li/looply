/**
 * Running one card after another.
 *
 * A venue's card has an end date, and until now that was the end of the venue: `campaign.create`
 * existed only inside the sign-up transaction, so once a card finished every customer saw "this
 * card has finished" for ever and nobody could start another. A loyalty scheme that can only be
 * run once is not a loyalty scheme.
 *
 * Two things had to change together. A venue needs to be able to start the next card, and
 * "current" has to stop meaning "the newest row". Picking the newest by start date means a
 * campaign scheduled for next month takes over the counter the moment it is saved — customers
 * would be told the card has not opened yet while the one they are holding is still running.
 */

import { campaignPhase } from "../campaign";
import type { Campaign } from "../types";

/**
 * The campaign a venue is actually running, out of all of them.
 *
 * In order: the one running now; failing that the next one due to start, because a venue
 * between cards should show what is coming rather than what is gone; failing that the one that
 * ended most recently, so a customer's old card still explains itself.
 */
export function pickCurrentCampaign(campaigns: Campaign[], now: Date): Campaign | null {
  if (campaigns.length === 0) return null;

  const running = campaigns
    .filter((campaign) => campaignPhase(campaign, now) === "running")
    // If two somehow overlap, the one that started most recently is the one staff just set up.
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());
  if (running[0]) return running[0];

  const upcoming = campaigns
    .filter((campaign) => campaignPhase(campaign, now) === "before")
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  if (upcoming[0]) return upcoming[0];

  const ended = [...campaigns].sort((a, b) => b.endsAt.getTime() - a.endsAt.getTime());
  return ended[0] ?? null;
}

export type NewCampaignInput = {
  name: string;
  startsAt: string;
  endsAt: string;
  stampCount: number;
  rewardLabel: string;
};

export type NewCampaignOutcome =
  | {
      ok: true;
      value: { name: string; startsAt: Date; endsAt: Date; stampCount: number; rewardLabel: string | null };
    }
  | { ok: false; field: keyof NewCampaignInput; message: string };

export function checkNewCampaign(
  input: NewCampaignInput,
  context: { existing: Campaign[]; now: Date; sectorAllowsRewards: boolean },
): NewCampaignOutcome {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 60) {
    return { ok: false, field: "name", message: "Give the card a name of 2 to 60 characters." };
  }

  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  if (Number.isNaN(startsAt.getTime())) {
    return { ok: false, field: "startsAt", message: "That start date is not a date." };
  }
  if (Number.isNaN(endsAt.getTime())) {
    return { ok: false, field: "endsAt", message: "That end date is not a date." };
  }
  if (endsAt.getTime() <= startsAt.getTime()) {
    return { ok: false, field: "endsAt", message: "The end must come after the start." };
  }

  if (!Number.isInteger(input.stampCount) || input.stampCount < 1 || input.stampCount > 20) {
    return { ok: false, field: "stampCount", message: "A card can have 1 to 20 stamps." };
  }

  /**
   * Two cards running at once would be ambiguous at the counter: a customer taps the tag and
   * there is no answer to which card they are collecting on. Refused rather than resolved by a
   * rule nobody at the till would be able to predict.
   */
  const clash = context.existing.find(
    (campaign) =>
      startsAt.getTime() < campaign.endsAt.getTime() &&
      endsAt.getTime() > campaign.startsAt.getTime(),
  );
  if (clash) {
    return {
      ok: false,
      field: "startsAt",
      message: `That overlaps “${clash.name}”, which runs until ${clash.endsAt
        .toISOString()
        .slice(0, 10)}. Start the new card after it ends.`,
    };
  }

  const reward = input.rewardLabel.trim().slice(0, 60);
  if (reward && !context.sectorAllowsRewards) {
    // Not a setting a manager can change (CLAUDE.md section 1).
    return {
      ok: false,
      field: "rewardLabel",
      message: "A betting or gambling venue's card records visits and offers no reward.",
    };
  }

  return {
    ok: true,
    value: { name, startsAt, endsAt, stampCount: input.stampCount, rewardLabel: reward || null },
  };
}

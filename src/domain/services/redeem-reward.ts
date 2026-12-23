/**
 * Handing over a reward.
 *
 * This is the one place in Looply where the card stops being only a record of visits, so it has
 * the tightest rules in the system:
 *
 *  - a tenant in a betting or gambling venue cannot redeem at all, whatever its settings say;
 *  - a reward exists only for a card that actually filled up;
 *  - one completion earns one reward, enforced by a unique index as well as by this code;
 *  - a reward can lapse, if the campaign says so.
 */

import { localDate } from "../calendar";
import type { Campaign, Card, Sector } from "../types";

/** A tenant may only redeem if its sector allows it. */
export function sectorAllowsRewards(sector: Sector): boolean {
  return sector === "general";
}

export const SECTOR_REFUSAL =
  "This venue's card is a visit record and redeems nothing. Rewards are not available for " +
  "betting and gambling venues.";

export type RedeemRefusal =
  | "sector_forbids"
  | "no_reward_configured"
  | "card_not_full"
  | "reward_expired"
  | "already_redeemed";

export const REDEEM_MESSAGES: Record<RedeemRefusal, string> = {
  sector_forbids: SECTOR_REFUSAL,
  no_reward_configured: "This card has no reward set. A manager can add one on the Campaign screen.",
  card_not_full: "This card is not full yet.",
  reward_expired: "This reward has lapsed. The customer can start collecting again.",
  already_redeemed: "This reward has already been handed over.",
};

export type RedeemInput = {
  sector: Sector;
  card: Pick<Card, "stamps" | "status">;
  /** When the card filled up. Null means it never has. */
  completedAt: Date | null;
  /** Whether a reward has already been recorded for THIS completion. */
  alreadyRedeemed: boolean;
  campaign: Campaign;
  now: Date;
};

export type RedeemOutcome =
  | {
      allowed: true;
      rewardLabel: string;
      stampsUsed: number;
      completedAt: Date;
      /** The card goes back to empty so the customer can start the next one. */
      stampsAfter: number;
    }
  | { allowed: false; code: RedeemRefusal; message: string };

function refuse(code: RedeemRefusal): RedeemOutcome {
  return { allowed: false, code, message: REDEEM_MESSAGES[code] };
}

/** When a reward lapses, or null if it never does. */
export function rewardExpiresAt(campaign: Campaign, completedAt: Date): Date | null {
  if (campaign.rewardExpiryDays === null) return null;
  return new Date(completedAt.getTime() + campaign.rewardExpiryDays * 24 * 60 * 60 * 1000);
}

export function evaluateRedemption(input: RedeemInput): RedeemOutcome {
  const { sector, card, completedAt, alreadyRedeemed, campaign, now } = input;

  // First, and not overridable: the sector decides whether rewards exist here at all.
  if (!sectorAllowsRewards(sector)) return refuse("sector_forbids");

  const rewardLabel = campaign.rewardLabel?.trim() ?? "";
  if (rewardLabel.length === 0) return refuse("no_reward_configured");

  if (card.stamps < campaign.stampCount || completedAt === null) return refuse("card_not_full");
  if (alreadyRedeemed) return refuse("already_redeemed");

  const lapsesAt = rewardExpiresAt(campaign, completedAt);
  if (lapsesAt !== null && now.getTime() > lapsesAt.getTime()) return refuse("reward_expired");

  return {
    allowed: true,
    rewardLabel,
    stampsUsed: card.stamps,
    completedAt,
    // The card empties so the customer can start the next one. The visits stay as they are, so
    // the history of how every stamp was earned survives the reward.
    stampsAfter: 0,
  };
}

/** For the card and the dashboard: what the customer is waiting to collect. */
export type RewardState =
  | { state: "collecting"; remaining: number }
  | { state: "ready"; rewardLabel: string; lapsesOn: string | null }
  | { state: "lapsed"; rewardLabel: string }
  | { state: "none" };

export function rewardState(input: {
  sector: Sector;
  card: Pick<Card, "stamps">;
  completedAt: Date | null;
  alreadyRedeemed: boolean;
  campaign: Campaign;
  timeZone: string;
  now: Date;
}): RewardState {
  const label = input.campaign.rewardLabel?.trim() ?? "";
  if (!sectorAllowsRewards(input.sector) || label.length === 0) return { state: "none" };

  if (input.card.stamps < input.campaign.stampCount || input.completedAt === null) {
    return { state: "collecting", remaining: input.campaign.stampCount - input.card.stamps };
  }
  if (input.alreadyRedeemed) {
    return { state: "collecting", remaining: input.campaign.stampCount - input.card.stamps };
  }

  const lapsesAt = rewardExpiresAt(input.campaign, input.completedAt);
  if (lapsesAt !== null && input.now.getTime() > lapsesAt.getTime()) {
    return { state: "lapsed", rewardLabel: label };
  }
  return {
    state: "ready",
    rewardLabel: label,
    lapsesOn: lapsesAt ? localDate(lapsesAt, input.timeZone) : null,
  };
}

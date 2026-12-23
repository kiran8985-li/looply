/**
 * Stamp rules — the heart of the system (CLAUDE.md section 6).
 *
 * These are pure functions over plain data. They decide; they never write. The caller runs the
 * approval and the stamp increment in one database transaction, and the database enforces the
 * same rules again (unique index, check constraints, triggers) in case the code is wrong.
 *
 * Rules:
 *  1. A stamp is added only when a staff member approves a visit.
 *  2. At most one approved visit per card per calendar day, in the VENUE's own time zone.
 *  3. `stamps` never exceeds the campaign's stamp count; at the last stamp the card completes.
 *  4. No approvals before `startsAt` or after `endsAt`.
 *  5. Approval and increment are one transaction (the caller's job; see the adapters).
 *  6. Voiding a stamp is manager-only and needs a reason.
 */

import { campaignPhase } from "./campaign";
import { localDate } from "./calendar";
import type { Campaign, CalendarDate, Card, CardStatus, StaffRole, Visit } from "./types";

/**
 * How long a check-in waits before it is too old to approve.
 *
 * A pending visit used to live for ever: a customer could tap at 10am and a staff member could
 * approve it at 11pm, or the next week. A check-in is a claim to be standing at the counter
 * right now, so it should stop being approvable long before the day ends.
 */
export const PENDING_VISIT_MINUTES = 60;

export type RefusalCode =
  | "visit_not_pending"
  | "visit_expired"
  | "campaign_not_started"
  | "campaign_ended"
  | "card_not_active"
  | "card_full"
  | "already_stamped_today";

export const REFUSAL_MESSAGES: Record<RefusalCode, string> = {
  visit_not_pending: "This check-in has already been decided.",
  visit_expired: "This check-in is too old. Ask the customer to tap the tag again.",
  campaign_not_started: "The campaign has not started yet.",
  campaign_ended: "The campaign has ended.",
  card_not_active: "This card is no longer active.",
  card_full: "This card already has all its stamps.",
  already_stamped_today: "This card already has a stamp today.",
};

export type ApprovalInput = {
  card: Card;
  campaign: Campaign;
  visit: Pick<Visit, "status" | "requestedAt">;
  /** Dates, in the venue's zone, on which this card already has an approved visit. */
  approvedDates: readonly CalendarDate[];
  /** The venue's IANA time zone. The calendar day is measured in this, never in UTC. */
  timeZone: string;
  now: Date;
};

export type ApprovalOutcome =
  | {
      allowed: true;
      /** The card's stamp count after approval. */
      stamps: number;
      /** The card's status after approval. */
      cardStatus: CardStatus;
      /** The venue-local date to write on the approved visit. */
      approvedDate: CalendarDate;
      /** True when this approval fills the card. */
      completesCard: boolean;
      /** Pass change message, e.g. "Stamp 3 recorded". */
      changeMessage: string;
    }
  | { allowed: false; code: RefusalCode; message: string };

function refuse(code: RefusalCode): ApprovalOutcome {
  return { allowed: false, code, message: REFUSAL_MESSAGES[code] };
}

/**
 * Decide whether a pending visit may be approved, and what the card looks like afterwards.
 * Checks run in the order a staff member would explain them.
 */
export function evaluateApproval(input: ApprovalInput): ApprovalOutcome {
  const { card, campaign, visit, approvedDates, timeZone, now } = input;

  if (visit.status !== "pending") return refuse("visit_not_pending");

  const phase = campaignPhase(campaign, now);
  if (phase === "before") return refuse("campaign_not_started");
  if (phase === "ended") return refuse("campaign_ended");

  if (card.status !== "active") {
    return refuse(card.stamps >= campaign.stampCount ? "card_full" : "card_not_active");
  }
  if (card.stamps >= campaign.stampCount) return refuse("card_full");

  // A check-in is a claim to be standing at the counter now, so it goes stale. This is checked
  // after the campaign and card, because "the campaign has ended" tells a staff member more
  // than "too old" — tapping again would not help them.
  const waitedMinutes = (now.getTime() - visit.requestedAt.getTime()) / 60000;
  if (waitedMinutes > PENDING_VISIT_MINUTES) return refuse("visit_expired");

  const today = localDate(now, timeZone);
  if (approvedDates.includes(today)) return refuse("already_stamped_today");

  const stamps = card.stamps + 1;
  const completesCard = stamps >= campaign.stampCount;

  return {
    allowed: true,
    stamps,
    cardStatus: completesCard ? "completed" : "active",
    approvedDate: today,
    completesCard,
    changeMessage: `Stamp ${stamps} recorded`,
  };
}

/**
 * The status a card should show, given its stamps and the campaign window. A card that ran out
 * of time shows `expired`; a full card stays `completed` even after the campaign ends.
 */
export function cardStatusFor(
  card: Pick<Card, "stamps">,
  campaign: Campaign,
  now: Date,
): CardStatus {
  if (card.stamps >= campaign.stampCount) return "completed";
  return campaignPhase(campaign, now) === "ended" ? "expired" : "active";
}

export type VoidOutcome =
  | { allowed: true; stamps: number; cardStatus: CardStatus }
  | { allowed: false; code: "not_a_manager" | "reason_required" | "visit_not_approved"; message: string };

/** Rule 6: voiding a stamp is manager-only and needs a reason. */
export function evaluateVoid(input: {
  role: StaffRole;
  reason: string;
  visit: Pick<Visit, "status">;
  card: Card;
  campaign: Campaign;
  now: Date;
}): VoidOutcome {
  if (input.role !== "manager") {
    return { allowed: false, code: "not_a_manager", message: "Only a manager can void a stamp." };
  }
  if (input.reason.trim().length === 0) {
    return { allowed: false, code: "reason_required", message: "A reason is required to void a stamp." };
  }
  if (input.visit.status !== "approved") {
    return { allowed: false, code: "visit_not_approved", message: "Only an approved visit can be voided." };
  }
  const stamps = Math.max(0, input.card.stamps - 1);
  return { allowed: true, stamps, cardStatus: cardStatusFor({ stamps }, input.campaign, input.now) };
}

/** How many stamps are still to collect. */
export function stampsRemaining(card: Pick<Card, "stamps">, campaign: Campaign): number {
  return Math.max(0, campaign.stampCount - card.stamps);
}

/** The "2 / 6" text used on the pass, the web card and the dashboard. */
export function stampsLabel(card: Pick<Card, "stamps">, campaign: Campaign): string {
  return `${card.stamps} / ${campaign.stampCount}`;
}

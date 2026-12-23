/**
 * Handing a reward over at the counter.
 *
 * The decision lives in redeem-reward.ts; this is the part that writes it down. The record and
 * the emptied card commit together in the adapter, and the database refuses a second reward for
 * the same completion even if this code is wrong.
 */

import { evaluateRedemption, type RedeemRefusal } from "./redeem-reward";
import type { Clock } from "@/ports/clock";
import { scopeOf, type StaffMember } from "@/ports/auth";
import type {
  AuditLogRepository,
  CardRepository,
  RedemptionRepository,
} from "@/ports/repositories";

export type RewardDeps = {
  cards: CardRepository;
  redemptions: RedemptionRepository;
  auditLog: AuditLogRepository;
  clock: Clock;
};

export type RewardOutcome =
  | { ok: true; rewardLabel: string; customerName: string; cardCode: string }
  | { ok: false; code: RedeemRefusal | "card_not_found"; message: string };

export async function handOverReward(
  deps: RewardDeps,
  input: { cardId: string; staff: StaffMember },
): Promise<RewardOutcome> {
  const scope = scopeOf(input.staff);
  const view = await deps.cards.findByCardId(scope, input.cardId);
  if (!view) {
    return { ok: false, code: "card_not_found", message: "That card is not in this organisation." };
  }

  const now = deps.clock.now();
  const alreadyRedeemed =
    view.completedAt !== null &&
    view.redemptions.some((r) => r.completedAt.getTime() === view.completedAt?.getTime());

  const outcome = evaluateRedemption({
    sector: view.organisation.sector,
    card: view.card,
    completedAt: view.completedAt,
    alreadyRedeemed,
    campaign: view.campaign,
    now,
  });
  if (!outcome.allowed) return { ok: false, code: outcome.code, message: outcome.message };

  await deps.redemptions.redeem(scope, {
    cardId: view.card.id,
    staffId: input.staff.id,
    rewardLabel: outcome.rewardLabel,
    stampsUsed: outcome.stampsUsed,
    completedAt: outcome.completedAt,
    redeemedAt: now,
    stampsAfter: outcome.stampsAfter,
  });

  await deps.auditLog.record({
    staffId: input.staff.id,
    action: "reward.redeem",
    targetType: "card",
    targetId: view.card.id,
    details: {
      cardCode: view.card.publicCode,
      reward: outcome.rewardLabel,
      stampsUsed: outcome.stampsUsed,
    },
    at: now,
  });

  return {
    ok: true,
    rewardLabel: outcome.rewardLabel,
    customerName: view.customer.fullName,
    cardCode: view.card.publicCode,
  };
}

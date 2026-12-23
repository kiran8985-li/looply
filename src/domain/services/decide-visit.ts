/**
 * Approving, rejecting and voting on a check-in — the rules of the Today screen.
 *
 * Rule 5 lives in the adapter: the approval and the stamp increment are one transaction. What
 * lives here is the decision about whether it may happen at all, and what must be written down
 * afterwards. Wallet updates run after the transaction has committed, and a Wallet failure is
 * retried, and recorded for a later catch-up if it still fails; it never undoes a stamp (CLAUDE.md
 * section 4). See wallet-push.ts.
 */

import {
  PENDING_VISIT_MINUTES,
  evaluateApproval,
  evaluateVoid,
  type RefusalCode,
} from "../stamp-rules";
import type { VisitSource } from "../types";
import type { Clock } from "@/ports/clock";
import { scopeOf } from "@/ports/auth";
import type { StaffMember } from "@/ports/auth";
import type {
  AuditLogRepository,
  CardRepository,
  CardView,
  VisitRepository,
} from "@/ports/repositories";
import type { WalletProvider, WalletSyncQueue } from "@/ports/wallet";
import type { Sleep } from "../retry";
import { pushToWallets } from "./wallet-push";

export type DecideDeps = {
  cards: CardRepository;
  visits: VisitRepository;
  auditLog: AuditLogRepository;
  wallets: WalletProvider[];
  /** Where a Wallet push that still fails after its retries is remembered. */
  walletSync: WalletSyncQueue;
  clock: Clock;
  /** Replaced in tests so the retry backoff never waits on a real timer. */
  sleep?: Sleep;
};

export type DecisionOutcome =
  | { ok: true; stamps: number; stampCount: number; completesCard: boolean; customerName: string }
  | { ok: false; code: RefusalCode | "visit_not_found" | "wrong_venue"; message: string };

async function loadVisitAndCard(
  deps: DecideDeps,
  staff: StaffMember,
  visitId: string,
): Promise<{ visit: NonNullable<Awaited<ReturnType<VisitRepository["byId"]>>>; view: CardView } | null> {
  // Both reads are scoped to the staff member's tenant, so a visit id from another organisation
  // simply does not exist as far as this caller is concerned.
  const scope = scopeOf(staff);
  const visit = await deps.visits.byId(scope, visitId);
  if (!visit) return null;
  const view = await deps.cards.findByCardId(scope, visit.cardId);
  return view ? { visit, view } : null;
}

export async function approveVisit(
  deps: DecideDeps,
  input: { visitId: string; staff: StaffMember; idChecked: boolean },
): Promise<DecisionOutcome> {
  const found = await loadVisitAndCard(deps, input.staff, input.visitId);
  if (!found) return { ok: false, code: "visit_not_found", message: "That check-in no longer exists." };

  const { visit, view } = found;
  if (view.venue.id !== input.staff.venueId) {
    return { ok: false, code: "wrong_venue", message: "That card belongs to another venue." };
  }

  const now = deps.clock.now();
  const outcome = evaluateApproval({
    card: view.card,
    campaign: view.campaign,
    visit,
    approvedDates: view.approvedDates,
    timeZone: view.venue.timeZone,
    now,
  });
  if (!outcome.allowed) return { ok: false, code: outcome.code, message: outcome.message };

  await deps.visits.approve({
    visitId: visit.id,
    staffId: input.staff.id,
    idChecked: input.idChecked,
    decidedAt: now,
    approvedDate: outcome.approvedDate,
    stamps: outcome.stamps,
    cardStatus: outcome.cardStatus,
    // Only the approval that fills the card records when it filled.
    completedAt: outcome.completesCard ? now : null,
  });

  await deps.auditLog.record({
    staffId: input.staff.id,
    action: "visit.approve",
    targetType: "visit",
    targetId: visit.id,
    details: {
      cardCode: view.card.publicCode,
      stamps: outcome.stamps,
      idChecked: input.idChecked,
      completed: outcome.completesCard,
    },
    at: now,
  });

  await pushToWallets(
    deps,
    view,
    {
      stamps: outcome.stamps,
      status: outcome.cardStatus,
      // The view was read before the approval, so today's stamp is not in it yet.
      approvedDates: [...view.approvedDates, outcome.approvedDate],
    },
    outcome.changeMessage,
  );

  return {
    ok: true,
    stamps: outcome.stamps,
    stampCount: view.campaign.stampCount,
    completesCard: outcome.completesCard,
    customerName: view.customer.fullName,
  };
}

export async function rejectVisit(
  deps: DecideDeps,
  input: { visitId: string; staff: StaffMember; reason: string | null },
): Promise<{ ok: boolean; message: string }> {
  const found = await loadVisitAndCard(deps, input.staff, input.visitId);
  if (!found) return { ok: false, message: "That check-in no longer exists." };
  if (found.view.venue.id !== input.staff.venueId) {
    return { ok: false, message: "That card belongs to another venue." };
  }
  if (found.visit.status !== "pending") {
    return { ok: false, message: "This check-in has already been decided." };
  }

  const now = deps.clock.now();
  await deps.visits.reject({
    visitId: found.visit.id,
    staffId: input.staff.id,
    decidedAt: now,
    reason: input.reason,
  });
  await deps.auditLog.record({
    staffId: input.staff.id,
    action: "visit.reject",
    targetType: "visit",
    targetId: found.visit.id,
    details: { cardCode: found.view.card.publicCode, reason: input.reason },
    at: now,
  });
  return { ok: true, message: "Check-in rejected." };
}

/**
 * The busy-counter route: staff scan the QR code on the customer's pass, and the visit is
 * created and approved in one step. The same rules apply — this skips the customer's tap, not
 * the staff decision, because a staff member is the one scanning.
 */
export async function scanAndApprove(
  deps: DecideDeps,
  input: { code: string; staff: StaffMember; idChecked: boolean; source?: VisitSource },
): Promise<DecisionOutcome> {
  const trimmed = input.code.trim();
  // Both lookups are inside the staff member's tenant. A token belonging to another
  // organisation's customer finds nothing here, even though the token itself is valid.
  const scope = scopeOf(input.staff);
  const view =
    (await deps.cards.findByTokenInTenant(scope, trimmed)) ??
    (await deps.cards.findByPublicCode(scope, trimmed.toUpperCase()));
  if (!view) {
    return { ok: false, code: "visit_not_found", message: "No card matches that code." };
  }
  if (view.venue.id !== input.staff.venueId) {
    return { ok: false, code: "wrong_venue", message: "That card belongs to another venue." };
  }

  const now = deps.clock.now();
  // Check the rules before creating anything, so a refused scan leaves no stray pending visit.
  // A scan is the staff member standing with the customer, so the clock starts now.
  const dryRun = evaluateApproval({
    card: view.card,
    campaign: view.campaign,
    visit: { status: "pending", requestedAt: now },
    approvedDates: view.approvedDates,
    timeZone: view.venue.timeZone,
    now,
  });
  if (!dryRun.allowed) return { ok: false, code: dryRun.code, message: dryRun.message };

  // Reuse a check-in the customer made, unless it has gone stale.
  const pendingToday = view.visits.find(
    (v) =>
      v.status === "pending" &&
      (now.getTime() - v.requestedAt.getTime()) / 60000 <= PENDING_VISIT_MINUTES,
  );
  const visit =
    pendingToday ??
    (await deps.visits.createPending({
      cardId: view.card.id,
      source: input.source ?? "staff_scan",
      requestedAt: now,
    }));

  return approveVisit(deps, { visitId: visit.id, staff: input.staff, idChecked: input.idChecked });
}

export async function voidStamp(
  deps: DecideDeps,
  input: { visitId: string; staff: StaffMember; reason: string },
): Promise<{ ok: boolean; message: string }> {
  const found = await loadVisitAndCard(deps, input.staff, input.visitId);
  if (!found) return { ok: false, message: "That visit no longer exists." };
  if (found.view.venue.id !== input.staff.venueId) {
    return { ok: false, message: "That card belongs to another venue." };
  }

  const now = deps.clock.now();
  const outcome = evaluateVoid({
    role: input.staff.role,
    reason: input.reason,
    visit: found.visit,
    card: found.view.card,
    campaign: found.view.campaign,
    now,
  });
  if (!outcome.allowed) return { ok: false, message: outcome.message };

  await deps.visits.voidStamp({
    visitId: found.visit.id,
    staffId: input.staff.id,
    decidedAt: now,
    reason: input.reason.trim(),
    stamps: outcome.stamps,
    cardStatus: outcome.cardStatus,
  });
  await deps.auditLog.record({
    staffId: input.staff.id,
    action: "visit.void",
    targetType: "visit",
    targetId: found.visit.id,
    details: { cardCode: found.view.card.publicCode, reason: input.reason.trim(), stamps: outcome.stamps },
    at: now,
  });

  // The pass must lose the voided stamp too, or it would show a stamp the card no longer has.
  const voidedDate = found.visit.approvedDate;
  await pushToWallets(
    deps,
    found.view,
    {
      stamps: outcome.stamps,
      status: outcome.cardStatus,
      approvedDates: found.view.approvedDates.filter((date) => date !== voidedDate),
    },
    `Stamp removed: ${outcome.stamps} of ${found.view.campaign.stampCount}`,
  );
  return { ok: true, message: "Stamp voided." };
}

/**
 * Keeping a customer's Wallet pass up to date with the database.
 *
 * The push itself never runs inside the transaction that saved the stamp — a Wallet being slow
 * or down must not hold a staff member at the counter, and must never roll back a stamp. What
 * DOES run inside that transaction is an outbox event saying the pass is out of date. That is
 * the difference the outbox makes: if this process dies a moment after the commit, the work is
 * still recorded and a later drain does it.
 *
 * The event carries no pass content, only which card and which Wallet. The drain reads the
 * card's current state, so a pass catches up to the truth rather than replaying an old stamp.
 */

import { afterFailure, summariseError, walletRevokeKey, walletSyncKey } from "../outbox";
import type { CardRepository, OutboxRepository } from "@/ports/repositories";
import type { PassSubject, WalletKind, WalletProvider } from "@/ports/wallet";

export type WalletPushDeps = {
  cards: CardRepository;
  wallets: WalletProvider[];
  outbox: OutboxRepository;
  clock: { now(): Date };
};

export const WALLET_SYNC = "wallet.sync" as const;
export const WALLET_REVOKE = "wallet.revoke" as const;

/**
 * Queue a pass update for every switched-on Wallet. Call this inside the transaction that
 * changed the card.
 */
export async function queueWalletSync(
  deps: Pick<WalletPushDeps, "wallets" | "outbox">,
  cardId: string,
): Promise<void> {
  for (const wallet of deps.wallets) {
    if (!wallet.isEnabled()) continue;
    await deps.outbox.enqueue({
      type: WALLET_SYNC,
      // Ten stamps in a day queue one push, not ten: they all mean "this pass is out of date".
      dedupeKey: walletSyncKey(cardId, wallet.kind),
      payload: { cardId, wallet: wallet.kind },
    });
  }
}

/**
 * Queue the retiring of a pass whose customer has been erased. Call this inside the erasure's
 * own transaction, so an erasure that commits cannot leave the Wallet copy behind.
 *
 * Queued for every Wallet that is switched on NOW. A Wallet switched on later will not be asked,
 * which is the right way round: it never held a pass for this card, so it has nothing to retire.
 */
export async function queueWalletRevoke(
  deps: Pick<WalletPushDeps, "wallets" | "outbox">,
  cardId: string,
): Promise<void> {
  for (const wallet of deps.wallets) {
    if (!wallet.isEnabled()) continue;
    await deps.outbox.enqueue({
      type: WALLET_REVOKE,
      dedupeKey: walletRevokeKey(cardId, wallet.kind),
      payload: { cardId, wallet: wallet.kind },
    });
  }
}

export type HandlerResult = { ok: true } | { ok: false; error: string };

/**
 * Retire one card's pass.
 *
 * Unlike a sync, this does NOT read the card back: by the time it runs there is deliberately no
 * customer left to describe, and a read that found nothing would look just like a card that had
 * been deleted. The card id is all the Wallet needs to empty and expire the object, so that is
 * all this carries.
 */
export async function handleWalletRevoke(
  deps: Pick<WalletPushDeps, "wallets">,
  payload: Record<string, unknown>,
): Promise<HandlerResult> {
  const cardId = typeof payload.cardId === "string" ? payload.cardId : null;
  const kind = payload.wallet as WalletKind | undefined;
  if (!cardId || !kind) return { ok: false, error: "Event is missing a card or a wallet." };

  const wallet = deps.wallets.find((w) => w.kind === kind);
  if (!wallet || !wallet.isEnabled()) return { ok: true };

  try {
    await wallet.revokePass(cardId);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: summariseError(error) };
  }
}

/** Bring one card's pass up to date, from the card's CURRENT state. */
export async function handleWalletSync(
  deps: WalletPushDeps,
  payload: Record<string, unknown>,
): Promise<HandlerResult> {
  const cardId = typeof payload.cardId === "string" ? payload.cardId : null;
  const kind = payload.wallet as WalletKind | undefined;
  if (!cardId || !kind) return { ok: false, error: "Event is missing a card or a wallet." };

  const wallet = deps.wallets.find((w) => w.kind === kind);
  // A Wallet that has been switched off since the event was queued: nothing left to do.
  if (!wallet || !wallet.isEnabled()) return { ok: true };

  const view = await deps.cards.findByCardIdAcrossTenants(cardId);
  // The card is gone, so there is no pass to bring up to date.
  if (!view) return { ok: true };

  const subject: PassSubject = {
    brand: {
      organisationName: view.organisation.name,
      disclaimer: view.organisation.disclaimer,
      brandInk: view.organisation.brandInk,
      logoUri: view.organisation.logoUri,
    },
    card: view.card,
    cardToken: view.cardToken,
    campaign: view.campaign,
    customerName: view.customer.fullName,
    venueName: view.venue.name,
    venueCountryCode: view.venue.countryCode,
    approvedDates: view.approvedDates,
  };

  try {
    await wallet.updatePass(subject, `Stamp ${view.card.stamps} recorded`);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: summariseError(error) };
  }
}

export type DrainResult = { claimed: number; done: number; retrying: number; gaveUp: number };

/**
 * Work through whatever is due. Safe to run from a cron, a command, or straight after a stamp:
 * claimed rows are locked, so two drains at once take different work.
 */
export async function drainOutbox(
  deps: WalletPushDeps,
  limit = 50,
): Promise<DrainResult> {
  const result: DrainResult = { claimed: 0, done: 0, retrying: 0, gaveUp: 0 };
  const now = deps.clock.now();
  const events = await deps.outbox.claim(limit, now);
  result.claimed = events.length;

  for (const event of events) {
    let outcome: HandlerResult;
    if (event.type === WALLET_SYNC) {
      outcome = await handleWalletSync(deps, event.payload);
    } else if (event.type === WALLET_REVOKE) {
      outcome = await handleWalletRevoke(deps, event.payload);
    } else {
      // Retried, not discarded: a deploy that drops a handler must not lose queued work.
      outcome = { ok: false, error: `No handler for "${event.type}".` };
    }

    if (outcome.ok) {
      await deps.outbox.done(event.id, deps.clock.now());
      result.done += 1;
      continue;
    }

    const next = afterFailure(event.attempts, deps.clock.now());
    if (next.giveUp) {
      await deps.outbox.giveUp(event.id, next.attempts, outcome.error, deps.clock.now());
      result.gaveUp += 1;
    } else {
      await deps.outbox.retryLater(event.id, next.attempts, next.nextAttemptAt, outcome.error);
      result.retrying += 1;
    }
  }

  return result;
}

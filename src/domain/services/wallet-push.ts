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

import { afterFailure, summariseError, walletSyncKey } from "../outbox";
import type { CardRepository, OutboxRepository } from "@/ports/repositories";
import type { PassSubject, WalletKind, WalletProvider } from "@/ports/wallet";

export type WalletPushDeps = {
  cards: CardRepository;
  wallets: WalletProvider[];
  outbox: OutboxRepository;
  clock: { now(): Date };
};

export const WALLET_SYNC = "wallet.sync" as const;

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

export type HandlerResult = { ok: true } | { ok: false; error: string };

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
    const outcome =
      event.type === WALLET_SYNC
        ? await handleWalletSync(deps, event.payload)
        : { ok: false as const, error: `No handler for "${event.type}".` };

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

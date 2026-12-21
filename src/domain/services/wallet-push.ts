/**
 * Pushing a card's current state to the Wallets, after the database transaction has committed.
 *
 * A Wallet failure never undoes a stamp (CLAUDE.md section 4). Each push is retried with a short
 * backoff; one that still fails is written to the durable `WalletSyncQueue`, so
 * `retryFailedWalletPushes` can bring the pass up to date later even if that customer never
 * gets another stamp. The pass is always rebuilt from the database, never from a stored copy.
 */

import { withRetry, type Sleep } from "../retry";
import type { CardRepository, CardView } from "@/ports/repositories";
import type { PassSubject, WalletProvider, WalletSyncQueue } from "@/ports/wallet";

export type WalletPushDeps = {
  cards: CardRepository;
  wallets: WalletProvider[];
  walletSync: WalletSyncQueue;
  clock: { now(): Date };
  /** Replaced in tests so backoff never waits on a real timer. */
  sleep?: Sleep;
};

/** What the card looks like after the change that was just committed. */
export type CardAfterChange = {
  stamps: number;
  status: CardView["card"]["status"];
  /** London dates of the approved visits after the change, oldest first. */
  approvedDates: CardView["approvedDates"];
};

function subjectFor(view: CardView, after: CardAfterChange): PassSubject {
  return {
    brand: {
      organisationName: view.organisation.name,
      disclaimer: view.organisation.disclaimer,
      brandInk: view.organisation.brandInk,
      logoUri: view.organisation.logoUri,
    },
    card: { ...view.card, stamps: after.stamps, status: after.status },
    cardToken: view.cardToken,
    campaign: view.campaign,
    customerName: view.customer.fullName,
    venueName: view.venue.name,
    approvedDates: after.approvedDates,
  };
}

function shortError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.slice(0, 300);
}

/** Never throws: a Wallet problem must not reach the caller that just saved a stamp. */
async function pushOne(
  deps: WalletPushDeps,
  wallet: WalletProvider,
  cardId: string,
  subject: PassSubject,
  changeMessage: string,
): Promise<boolean> {
  try {
    await withRetry(() => wallet.updatePass(subject, changeMessage), { sleep: deps.sleep });
  } catch (error) {
    console.error(`[looply] ${wallet.kind} wallet update failed for card ${cardId}`, error);
    try {
      await deps.walletSync.recordFailure({
        cardId,
        wallet: wallet.kind,
        error: shortError(error),
        at: deps.clock.now(),
      });
    } catch (recordError) {
      console.error(`[looply] could not record the failed ${wallet.kind} push for card ${cardId}`, recordError);
    }
    return false;
  }
  try {
    await deps.walletSync.clear(cardId, wallet.kind);
  } catch (clearError) {
    console.error(`[looply] could not clear the ${wallet.kind} sync record for card ${cardId}`, clearError);
  }
  return true;
}

/** Push the card's new state to every switched-on Wallet. Never throws into the caller. */
export async function pushToWallets(
  deps: WalletPushDeps,
  view: CardView,
  after: CardAfterChange,
  changeMessage: string,
): Promise<void> {
  const subject = subjectFor(view, after);
  for (const wallet of deps.wallets) {
    if (!wallet.isEnabled()) continue;
    await pushOne(deps, wallet, view.card.id, subject, changeMessage);
  }
}

export type CatchUpResult = { attempted: number; succeeded: number; failed: number; dropped: number };

/**
 * Work through pushes that failed earlier. Each is rebuilt from the card's current database
 * state. A card that no longer exists is dropped; a Wallet that is switched off keeps its record.
 */
export async function retryFailedWalletPushes(
  deps: WalletPushDeps,
  limit = 50,
): Promise<CatchUpResult> {
  const result: CatchUpResult = { attempted: 0, succeeded: 0, failed: 0, dropped: 0 };
  const pending = await deps.walletSync.listPending(limit);

  for (const item of pending) {
    const wallet = deps.wallets.find((w) => w.kind === item.wallet);
    // No signed-in staff member here, so no tenant scope: this job spans every tenant by
    // design, and only ever pushes a card's own state back to that card's own pass.
    const view = await deps.cards.findByCardIdAcrossTenants(item.cardId);
    if (!view) {
      // The card is gone; there is nothing left to bring up to date.
      await deps.walletSync.clear(item.cardId, item.wallet);
      result.dropped++;
      continue;
    }
    // A Wallet that is switched off right now keeps its record for when it comes back.
    if (!wallet || !wallet.isEnabled()) continue;
    result.attempted++;
    const ok = await pushOne(
      deps,
      wallet,
      item.cardId,
      subjectFor(view, {
        stamps: view.card.stamps,
        status: view.card.status,
        approvedDates: view.approvedDates,
      }),
      `Stamp ${view.card.stamps} recorded`,
    );
    if (ok) result.succeeded++;
    else result.failed++;
  }
  return result;
}

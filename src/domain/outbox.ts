/**
 * What to do with a piece of outbox work after it fails.
 *
 * Plain arithmetic, so the backoff can be reasoned about and tested without waiting for a real
 * clock or a real failure.
 */

export const MAX_ATTEMPTS = 8;

/** 1, 2, 4, 8, 16, 32, 60, 60 minutes. Long enough to ride out an outage, short enough to catch up. */
export const BACKOFF_MINUTES: readonly number[] = [1, 2, 4, 8, 16, 32, 60, 60];

export type AfterFailure =
  | { giveUp: false; attempts: number; nextAttemptAt: Date; waitMinutes: number }
  | { giveUp: true; attempts: number };

export function afterFailure(attemptsSoFar: number, now: Date): AfterFailure {
  const attempts = attemptsSoFar + 1;
  if (attempts >= MAX_ATTEMPTS) return { giveUp: true, attempts };

  const waitMinutes = BACKOFF_MINUTES[attempts - 1] ?? BACKOFF_MINUTES[BACKOFF_MINUTES.length - 1] ?? 60;
  return {
    giveUp: false,
    attempts,
    waitMinutes,
    nextAttemptAt: new Date(now.getTime() + waitMinutes * 60_000),
  };
}

/**
 * The key that stops the same work queueing twice.
 *
 * Ten stamps on one card in a day need one Wallet push, not ten: they all describe the same
 * thing, "this card's pass is out of date".
 */
export function walletRevokeKey(cardId: string, wallet: string): string {
  return `wallet.revoke:${cardId}:${wallet}`;
}

export function walletSyncKey(cardId: string, wallet: string): string {
  return `wallet.sync:${cardId}:${wallet}`;
}

/** A short, safe error summary. Never the whole thing, and never a credential. */
export function summariseError(error: unknown, limit = 300): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/\s+/g, " ").trim().slice(0, limit);
}

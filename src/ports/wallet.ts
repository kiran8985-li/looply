/**
 * Wallet port. One interface for Apple and Google, so a Wallet can be switched off, swapped or
 * added without touching the stamp rules. The database is the source of truth: these methods
 * only push a copy outwards, and a failure here must never undo a stamp.
 */

import type { Campaign, Card, CalendarDate } from "@/domain/types";

export type WalletKind = "apple" | "google";

export type PassBrand = {
  /** The tenant's name, as it appears on the pass. */
  organisationName: string;
  disclaimer: string;
  /** Hex, e.g. "#1c2a4a". */
  brandInk: string;
  logoUri: string | null;
};

export type PassSubject = {
  brand: PassBrand;
  card: Card;
  /** The card's random token. It is what the pass QR code carries. Never logged. */
  cardToken: string;
  campaign: Campaign;
  customerName: string;
  venueName: string;
  /** London dates of the approved visits, oldest first, for the visit list on the pass. */
  approvedDates: CalendarDate[];
};

export interface WalletProvider {
  readonly kind: WalletKind;
  /** False when the Wallet's environment variables are absent; callers then hide its button. */
  isEnabled(): boolean;
  /** The "Add to Wallet" target for this card, or null when the Wallet is off. */
  addToWalletUrl(subject: PassSubject): Promise<string | null>;
  /** Push the new stamp count to the Wallet. Runs after the database transaction commits. */
  updatePass(subject: PassSubject, changeMessage: string): Promise<void>;
}

/** Used while a Wallet's keys are absent: every call is a no-op and the web card carries on. */
export class DisabledWalletProvider implements WalletProvider {
  constructor(readonly kind: WalletKind) {}
  isEnabled(): boolean {
    return false;
  }
  async addToWalletUrl(): Promise<string | null> {
    return null;
  }
  async updatePass(): Promise<void> {
    // Nothing to update: this Wallet is switched off.
  }
}

/** A push that failed even after its retries, waiting for a later run to catch the pass up. */
export type WalletSyncFailure = {
  cardId: string;
  wallet: WalletKind;
  attempts: number;
};

/**
 * Durable record of Wallet pushes that did not get through. It stores no pass content: a later
 * run reads the card's current state from the database, so the pass catches up to the truth
 * rather than replaying an old stamp.
 */
export interface WalletSyncQueue {
  /** Remember a failed push. A repeat failure for the same card and Wallet bumps `attempts`. */
  recordFailure(input: { cardId: string; wallet: WalletKind; error: string; at: Date }): Promise<void>;
  /** The card's pass is now up to date in this Wallet. */
  clear(cardId: string, wallet: WalletKind): Promise<void>;
  /** Oldest failures first. */
  listPending(limit: number): Promise<WalletSyncFailure[]>;
}

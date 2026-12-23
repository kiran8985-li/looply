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

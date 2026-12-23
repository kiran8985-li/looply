/**
 * Domain types. Plain TypeScript: no framework, database or vendor imports (CLAUDE.md section 4).
 *
 * The card is a visit record only. Nothing here issues, redeems or values anything.
 */

/**
 * The default disclaimer, and the mandatory one for a gambling or betting venue. A tenant may
 * set its own wording; it may not have none.
 */
export const DEFAULT_DISCLAIMER = "Visit record only. Not a redeemable ticket." as const;

export type CardStatus = "active" | "completed" | "expired";
export type VisitStatus = "pending" | "approved" | "rejected" | "voided";
export type VisitSource = "nfc" | "qr" | "staff_scan" | "registration";
export type StaffRole = "staff" | "manager";

/**
 * What kind of business a tenant is.
 *
 * It is not a preference. A betting venue does not get a redeemable card by changing a setting,
 * because a loyalty scheme that hands something over is a different thing, in a sector where
 * schemes are scrutinised for incentivising play.
 */
export type Sector = "general" | "gambling_betting";

/**
 * A calendar date as `YYYY-MM-DD`, in the venue's own time zone — never UTC, and never assumed
 * to be London's. See src/domain/calendar.ts.
 */
export type CalendarDate = string;

export type Campaign = {
  id: string;
  name: string;
  startsAt: Date;
  endsAt: Date;
  stampCount: number;
  /** Display text only. The app issues nothing. */
  stampLabels: readonly string[];
  /** What a full card earns, e.g. "A free coffee". Null where nothing is offered. */
  rewardLabel: string | null;
  /** Days a full card has to be redeemed. Null means the reward never lapses. */
  rewardExpiryDays: number | null;
};

export type Card = {
  id: string;
  publicCode: string;
  status: CardStatus;
  stamps: number;
};

export type Visit = {
  id: string;
  cardId: string;
  source: VisitSource;
  status: VisitStatus;
  requestedAt: Date;
  decidedAt: Date | null;
  approvedDate: CalendarDate | null;
  staffId: string | null;
  idChecked: boolean;
  reason: string | null;
};

/**
 * Repository ports. Interfaces only — no framework, database or vendor types, so the Prisma
 * implementation in src/adapters/db/prisma can be swapped without touching anything else.
 */

import type { Campaign, Card, CardStatus, LondonDate, Visit, VisitSource } from "@/domain/types";

export type Venue = {
  id: string;
  name: string;
  slug: string;
  latitude: number | null;
  longitude: number | null;
};

/** A card with everything a screen or a pass needs, in one read. */
export type CardView = {
  card: Card;
  /** The card's random token, for the pass QR code and the web card link. Never logged. */
  cardToken: string;
  campaign: Campaign;
  venue: Venue;
  customer: { id: string; fullName: string };
  visits: Visit[];
  /** London dates on which this card already has an approved visit. */
  approvedDates: LondonDate[];
};

export type CampaignUpdate = {
  campaignId: string;
  name: string;
  startsAt: Date;
  endsAt: Date;
  stampCount: number;
  stampLabels: string[];
};

export interface CampaignRepository {
  /** The most stamps any card on this campaign holds, so a manager cannot shorten it below that. */
  highestStampsHeld(campaignId: string): Promise<number>;
  update(input: CampaignUpdate): Promise<void>;
  /** The campaign a venue is currently running, by venue slug. */
  currentForVenue(slug: string): Promise<{ venue: Venue; campaign: Campaign } | null>;
  byId(campaignId: string): Promise<{ venue: Venue; campaign: Campaign } | null>;
}

export interface CardRepository {
  findByToken(token: string): Promise<CardView | null>;
  findByCardId(cardId: string): Promise<CardView | null>;
  findByPublicCode(publicCode: string): Promise<CardView | null>;
  countForCampaign(campaignId: string): Promise<number>;
  /** The card a customer already holds for a campaign, if any. */
  findForCustomerMobile(campaignId: string, mobile: string): Promise<CardView | null>;
}

export type RegistrationInput = {
  campaignId: string;
  venueSlug: string;
  fullName: string;
  /** Normalised to +447… */
  mobile: string;
  consentAt: Date;
  token: string;
  /** Null when registration is not counted as a visit. */
  firstVisitSource: VisitSource | null;
};

export type RegistrationResult = {
  customerId: string;
  cardId: string;
  publicCode: string;
  token: string;
  firstVisitId: string | null;
  /** True when this mobile already had a card for this campaign and we returned that one. */
  existing: boolean;
};

export interface RegistrationStore {
  /**
   * Creates customer, card and (per the owner's decision) the first pending visit in ONE
   * transaction, so a double submit cannot produce two cards. If the mobile already holds a
   * card for this campaign, returns that card with `existing: true`.
   */
  register(input: RegistrationInput): Promise<RegistrationResult>;
}

export type ApprovalWrite = {
  visitId: string;
  staffId: string;
  idChecked: boolean;
  decidedAt: Date;
  approvedDate: LondonDate;
  stamps: number;
  cardStatus: CardStatus;
};

export interface VisitRepository {
  createPending(input: { cardId: string; source: VisitSource; requestedAt: Date }): Promise<Visit>;
  byId(visitId: string): Promise<Visit | null>;
  pendingForVenue(venueSlug: string): Promise<Array<{ visit: Visit; card: CardView }>>;
  /** Rule 5: the approval and the stamp increment commit together. */
  approve(write: ApprovalWrite): Promise<void>;
  reject(input: { visitId: string; staffId: string; decidedAt: Date; reason: string | null }): Promise<void>;
  /** Rule 6: manager-only, with a reason. The stamp comes off in the same transaction. */
  voidStamp(input: {
    visitId: string;
    staffId: string;
    decidedAt: Date;
    reason: string;
    stamps: number;
    cardStatus: CardStatus;
  }): Promise<void>;
}

export type TodayTotals = {
  registeredCustomers: number;
  visitsToday: number;
  pendingVerifications: number;
  completedCards: number;
};

export type ActivityEntry = {
  id: string;
  at: Date;
  kind: "registration" | "approved" | "rejected" | "voided";
  cardCode: string;
  customerName: string;
  staffName: string | null;
  idChecked: boolean;
  reason: string | null;
};

export type CustomerSummary = {
  cardId: string;
  cardCode: string;
  token: string;
  customerName: string;
  mobile: string;
  stamps: number;
  stampCount: number;
  status: CardStatus;
  pending: number;
  lastVisitAt: Date | null;
};

export type CustomerExportRow = {
  cardCode: string;
  customerName: string;
  mobile: string;
  stamps: number;
  status: CardStatus;
  registeredAt: Date;
  consentAt: Date;
  lastStampAt: Date | null;
};

export type VisitExportRow = {
  cardCode: string;
  customerName: string;
  source: string;
  status: string;
  requestedAt: Date;
  decidedAt: Date | null;
  approvedDate: LondonDate | null;
  staffName: string | null;
  idChecked: boolean;
  reason: string | null;
};

/** Reads for the staff dashboard. Separate from the write repositories on purpose. */
export interface DashboardRepository {
  exportCustomers(venueSlug: string): Promise<CustomerExportRow[]>;
  exportVisits(venueSlug: string): Promise<VisitExportRow[]>;
  todayTotals(venueSlug: string, londonDate: LondonDate): Promise<TodayTotals>;
  activity(venueSlug: string, limit: number): Promise<ActivityEntry[]>;
  /** Search by name, mobile or card code. An empty query lists the most recent. */
  searchCustomers(venueSlug: string, query: string, limit: number): Promise<CustomerSummary[]>;
}

export type AuditEntry = {
  staffId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  details?: Record<string, unknown>;
  at: Date;
};

export interface AuditLogRepository {
  record(entry: AuditEntry): Promise<void>;
}

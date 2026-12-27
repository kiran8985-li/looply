/**
 * Repository ports. Interfaces only — no framework, database or vendor types, so the Prisma
 * implementation in src/adapters/db/prisma can be swapped without touching anything else.
 */

import type { TenantSummary } from "@/domain/platform-admin";
import type {
  Campaign,
  CalendarDate,
  Card,
  CardStatus,
  Sector,
  Visit,
  VisitSource,
} from "@/domain/types";

/**
 * Proof that a caller is acting for exactly one tenant.
 *
 * Every repository method that reads or writes tenant data takes one. It is not a filter a
 * caller may remember to apply — it is an argument they cannot leave out, so the type checker
 * catches the mistake that rule 8 exists to prevent.
 */
export type TenantScope = { organisationId: string };

export type Organisation = {
  id: string;
  name: string;
  slug: string;
  /** Decides whether this tenant may redeem rewards at all. */
  sector: Sector;
  /** Shown on every card view and pass. */
  disclaimer: string;
  brandInk: string;
  brandAccent: string;
  logoUri: string | null;
};

export type Venue = {
  id: string;
  organisationId: string;
  name: string;
  slug: string;
  /** IANA zone. The calendar day the stamp rules use is measured in this. */
  timeZone: string;
  /** ISO 3166-1 alpha-2. Not derived from the zone: one zone can span several countries. */
  countryCode: string;
  latitude: number | null;
  longitude: number | null;
};

/** A card with everything a screen or a pass needs, in one read. */
export type RedemptionRow = {
  id: string;
  rewardLabel: string;
  stampsUsed: number;
  completedAt: Date;
  redeemedAt: Date;
  staffName: string | null;
};

export type CardView = {
  organisation: Organisation;
  card: Card;
  /** When this card last filled up, or null if it never has. */
  completedAt: Date | null;
  /** Rewards already handed over on this card, newest first. */
  redemptions: RedemptionRow[];
  /** The card's random token, for the pass QR code and the web card link. Never logged. */
  cardToken: string;
  campaign: Campaign;
  venue: Venue;
  customer: { id: string; fullName: string; erasedAt: Date | null };
  visits: Visit[];
  /** London dates on which this card already has an approved visit. */
  approvedDates: CalendarDate[];
};

export type CampaignUpdate = {
  campaignId: string;
  name: string;
  startsAt: Date;
  endsAt: Date;
  stampCount: number;
  stampLabels: string[];
  rewardLabel: string | null;
  rewardExpiryDays: number | null;
};

export interface CampaignRepository {
  /** The most stamps any card on this campaign holds, so a manager cannot shorten it below that. */
  highestStampsHeld(scope: TenantScope, campaignId: string): Promise<number>;
  update(scope: TenantScope, input: CampaignUpdate): Promise<void>;
  /**
   * The campaign a venue is currently running, by venue slug. This one is unscoped on purpose:
   * it serves the customer pages, which have no signed-in tenant — a venue slug is public, like
   * the sign on the door. It returns no customer data.
   */
  currentForVenue(slug: string): Promise<{ organisation: Organisation; venue: Venue; campaign: Campaign } | null>;
  /** Every campaign a venue has run, newest first. Scoped. */
  allForVenue(scope: TenantScope, venueId: string): Promise<Campaign[]>;
  /** Start the next card. Answers ok:false when the venue is not the caller's. */
  createForVenue(
    scope: TenantScope,
    venueId: string,
    input: {
      name: string;
      startsAt: Date;
      endsAt: Date;
      stampCount: number;
      rewardLabel: string | null;
    },
  ): Promise<{ ok: boolean }>;
}

export interface CardRepository {
  /**
   * Unscoped on purpose: the token IS the authorisation. It is 128 random bits, it reaches only
   * the customer holding the card, and the page it serves shows that one card.
   */
  findByToken(token: string): Promise<CardView | null>;
  /** Staff-facing: the same lookup, confined to the caller's tenant. */
  findByTokenInTenant(scope: TenantScope, token: string): Promise<CardView | null>;
  /** Staff-facing: a card inside the caller's tenant, or null. */
  findByCardId(scope: TenantScope, cardId: string): Promise<CardView | null>;
  /**
   * Platform-internal, and the ONLY unscoped read of a card by id.
   *
   * The Wallet catch-up job works through failures across every tenant; it has no signed-in
   * staff member and so no scope. It is never reachable from a request, and its result is only
   * ever pushed back to that card's own Wallet pass. Any new caller of this needs the same
   * justification, written down.
   */
  findByCardIdAcrossTenants(cardId: string): Promise<CardView | null>;
  /** Staff-facing: a printed card code inside the caller's tenant, or null. */
  findByPublicCode(scope: TenantScope, publicCode: string): Promise<CardView | null>;
  /**
   * Erase the customer behind a card: destroy what identifies them, keep what happened.
   *
   * One transaction, because a half-done erasure is worse than none. It writes the audit entry
   * and queues the Wallet revoke inside that transaction too, so a process that stops a moment
   * after the commit still leaves the work to be done rather than losing it (CLAUDE.md
   * section 4).
   */
  eraseCustomer(scope: TenantScope, input: EraseCustomerInput): Promise<EraseCustomerResult>;
}

export type EraseCustomerInput = {
  cardId: string;
  staffId: string;
  /**
   * A fresh token for each card of theirs, so every link on their phone stops working.
   *
   * A function rather than a value because one person can hold several cards at a venue — one
   * per campaign they joined — and two cards cannot share a token.
   */
  deadToken: (cardId: string) => string;
  /**
   * The Wallets switched on right now, each of which may be holding a pass with this person's
   * name on it. A revoke is queued for each INSIDE the erasure's transaction: the Wallet copy
   * is the one piece of this that lives outside our database, so losing the instruction to
   * retire it is the failure that would leave someone erased everywhere except the phone in
   * their pocket.
   */
  revokeWallets: readonly string[];
  at: Date;
};

export type EraseCustomerResult =
  | { ok: true; cardCode: string; cardsErased: number; devicesRemoved: number }
  | {
      ok: false;
      /**
       * `shared_with_another_tenant`: this customer row also backs a card outside the caller's
       * organisation, so erasing it here would destroy someone else's data (rule 12). It cannot
       * happen with today's registration, which gives each campaign its own customer row; the
       * check is there because erasure is the one action with no way back.
       */
      code: "not_found" | "already_erased" | "shared_with_another_tenant";
    };

export type RegistrationInput = {
  campaignId: string;
  venueSlug: string;
  fullName: string;
  /** Normalised to +447… */
  mobile: string;
  consentAt: Date;
  consentMethod: "self" | "venue_tablet";
  /** Set only for a tablet registration: the staff member who was serving. */
  registeredByStaffId: string | null;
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

export type TenantSignUp = {
  organisationName: string;
  organisationSlug: string;
  venueName: string;
  venueSlug: string;
  timeZone: string;
  sector: Sector;
  disclaimer: string;
  campaignName: string;
  stampCount: number;
  stampLabels: string[];
  startsAt: Date;
  endsAt: Date;
  managerName: string;
  managerEmail: string;
  authUserId: string;
};

export type TenantCreated = {
  organisationId: string;
  venueId: string;
  venueSlug: string;
  campaignId: string;
  staffId: string;
};

export type StaffRow = {
  id: string;
  name: string;
  email: string | null;
  role: "staff" | "manager";
  venueId: string;
  venueName: string;
  createdAt: Date;
};

export interface StaffRepository {
  /**
   * The identity-provider id behind a staff row, read before removing them so their account can
   * be deleted too. Scoped like everything else: one tenant may not learn another's ids.
   */
  authUserIdOf(scope: TenantScope, staffId: string): Promise<string | null>;
  /** Everyone in the caller's tenant. */
  list(scope: TenantScope): Promise<StaffRow[]>;
  add(
    scope: TenantScope,
    input: { name: string; email: string; role: "staff" | "manager"; venueId: string; authUserId: string },
  ): Promise<StaffRow>;
  setRole(scope: TenantScope, staffId: string, role: "staff" | "manager"): Promise<void>;
  remove(scope: TenantScope, staffId: string): Promise<void>;
  emailTakenAnywhere(email: string): Promise<boolean>;
  /** The venues this tenant runs, for the "which venue" choice. */
  venues(scope: TenantScope): Promise<Array<{ id: string; name: string }>>;
}

/** What the health page reports. Never a secret, only whether one is present and works. */
export type HealthReport = {
  databaseOk: boolean;
  databaseDetail: string;
  appliedMigrations: number;
  latestMigration: string | null;
  pendingWalletPushes: number;
  /** Cards whose stamp count disagrees with their ledger. Expected to be zero, always. */
  ledgerMismatches: number;
  ledgerEntries: number;
  outboxPending: number;
  outboxDueNow: number;
  outboxFailed: number;
};

export type LedgerRow = {
  at: Date;
  cardCode: string;
  customerName: string;
  kind: "stamp" | "reversal" | "redemption";
  delta: number;
  balanceAfter: number;
  staffName: string | null;
  localDate: CalendarDate | null;
  reason: string | null;
};

export interface LedgerRepository {
  /** Every movement for the tenant, newest first. */
  recent(scope: TenantScope, limit: number): Promise<LedgerRow[]>;
  /** The whole ledger for an export, oldest first so it reads as a statement. */
  forExport(scope: TenantScope, venueSlug: string): Promise<LedgerRow[]>;
}

export interface HealthRepository {
  check(): Promise<HealthReport>;
}

export interface TenantStore {
  /**
   * Every tenant, in aggregate, for the platform overview.
   *
   * The ONLY unscoped read of tenant data in the product, and the exception is deliberate: an
   * operator cannot run a platform without knowing which businesses are on it. What it returns
   * is counts and configuration — never a customer's name, never a mobile number, never a card
   * token. The operator of a platform does not need to read a café's customer list to run the
   * platform, and a tenant handing over its customers' details did not agree to that.
   *
   * Any new caller of this needs the same justification, written down.
   */
  summariesAcrossTenants(now: Date): Promise<TenantSummary[]>;
  /** Slugs already in use, so a new one can step around them. */
  takenOrganisationSlugs(): Promise<string[]>;
  takenVenueSlugs(): Promise<string[]>;
  /** Organisation, venue, campaign and first manager, in one transaction. */
  create(input: TenantSignUp): Promise<TenantCreated>;
  /** Whether anyone already signed up with this email. */
  emailTaken(email: string): Promise<boolean>;
  /** The tenant's look and the venue's own settings, for the screen that edits them. */
  branding(scope: TenantScope, venueId: string): Promise<TenantBranding | null>;
  /** Save it. The gambling disclaimer rule is checked here too, by the database. */
  saveBranding(scope: TenantScope, input: TenantBrandingInput): Promise<void>;
  /**
   * Save the venue's own settings. Scoped by organisation AND venue, because a manager belongs
   * to one venue and may not reach another tenant's — or another of their own.
   */
  saveVenueSettings(
    scope: TenantScope,
    venueId: string,
    input: { timeZone: string; countryCode: string },
  ): Promise<void>;
}

export type TenantBranding = {
  organisationName: string;
  venueTimeZone: string;
  venueCountryCode: string;
  sector: "general" | "gambling_betting";
  brandInk: string;
  brandAccent: string;
  logoUri: string | null;
  disclaimer: string;
};

export type TenantBrandingInput = {
  organisationName: string;
  brandInk: string;
  brandAccent: string;
  logoUri: string | null;
  disclaimer: string;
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
  approvedDate: CalendarDate;
  stamps: number;
  cardStatus: CardStatus;
  /** Set on the approval that fills the card; the reward expiry is counted from it. */
  completedAt: Date | null;
};

export interface VisitRepository {
  createPending(input: { cardId: string; source: VisitSource; requestedAt: Date }): Promise<Visit>;
  /** Staff-facing: a visit inside the caller's tenant, or null. */
  byId(scope: TenantScope, visitId: string): Promise<Visit | null>;
  /**
   * Check-ins waiting for a decision, newest-eligible first.
   *
   * `notBefore` is the staleness cutoff, passed in rather than assumed, so the queue shows
   * exactly what the approval rule would accept. Without it the screen listed every pending
   * visit ever made and offered staff rows that refuse when pressed.
   */
  pending(
    scope: TenantScope,
    venueSlug: string,
    notBefore: Date,
  ): Promise<Array<{ visit: Visit; card: CardView }>>;
  /** How many lapsed today without anyone deciding, so they are not simply invisible. */
  lapsedToday(
    scope: TenantScope,
    venueSlug: string,
    input: { since: Date; notBefore: Date },
  ): Promise<number>;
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
  /** When the card last filled up, for working out whether a reward is waiting. */
  completedAt: Date | null;
  /** True when a reward has already been handed over for that completion. */
  rewardRedeemed: boolean;
  cardCode: string;
  token: string;
  customerName: string;
  /** Null once the customer has been erased. */
  mobile: string | null;
  /** Set when this customer asked to be forgotten and was. The card's stamps still stand. */
  erasedAt: Date | null;
  /**
   * How many cards this person holds at this tenant, counting earlier campaigns. One until a
   * venue has run a second card; erasure covers all of them, so the screen has to say so.
   */
  cardCount: number;
  stamps: number;
  stampCount: number;
  status: CardStatus;
  pending: number;
  lastVisitAt: Date | null;
};

export type CustomerExportRow = {
  cardCode: string;
  customerName: string;
  /** Null once the customer has been erased: there is no number left to export. */
  mobile: string | null;
  stamps: number;
  status: CardStatus;
  registeredAt: Date;
  consentAt: Date;
  consentMethod: "self" | "venue_tablet";
  /** The staff member who was serving when a tablet registration was taken. */
  registeredByName: string | null;
  lastStampAt: Date | null;
};

export type VisitExportRow = {
  cardCode: string;
  customerName: string;
  source: string;
  status: string;
  requestedAt: Date;
  decidedAt: Date | null;
  approvedDate: CalendarDate | null;
  staffName: string | null;
  idChecked: boolean;
  reason: string | null;
};

/** Reads for the staff dashboard. Separate from the write repositories on purpose. */
export interface DashboardRepository {
  exportCustomers(scope: TenantScope, venueSlug: string): Promise<CustomerExportRow[]>;
  exportVisits(scope: TenantScope, venueSlug: string): Promise<VisitExportRow[]>;
  todayTotals(scope: TenantScope, venueSlug: string, londonDate: CalendarDate): Promise<TodayTotals>;
  activity(scope: TenantScope, venueSlug: string, limit: number): Promise<ActivityEntry[]>;
  /** Search by name, mobile or card code. An empty query lists the most recent. */
  searchCustomers(scope: TenantScope, venueSlug: string, query: string, limit: number): Promise<CustomerSummary[]>;
}

export type AuditEntry = {
  staffId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  details?: Record<string, unknown>;
  at: Date;
};

export type RedemptionWrite = {
  cardId: string;
  staffId: string;
  rewardLabel: string;
  stampsUsed: number;
  completedAt: Date;
  redeemedAt: Date;
  /** The card goes back to this many stamps so the customer can start again. */
  stampsAfter: number;
};

export interface RedemptionRepository {
  /**
   * Records the reward and empties the card in ONE transaction. A unique index on
   * (card_id, completed_at) means a second attempt at the same completion is refused by the
   * database, not only by the code.
   */
  redeem(scope: TenantScope, write: RedemptionWrite): Promise<void>;
  /** Rewards handed over across the tenant, newest first. */
  recent(scope: TenantScope, limit: number): Promise<RedemptionRow[]>;
}

export type OutboxEventRow = {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  attempts: number;
};

export type OutboxCounts = { pending: number; failed: number; dueNow: number };

export interface OutboxRepository {
  /**
   * Adds work. At most one pending event per dedupe key, so ten stamps on one card queue one
   * Wallet push rather than ten. Written inside the transaction that caused it.
   */
  enqueue(input: {
    type: string;
    dedupeKey: string | null;
    payload: Record<string, unknown>;
  }): Promise<void>;
  /** Takes up to `limit` events that are due, locked so another drain skips them. */
  claim(limit: number, now: Date): Promise<OutboxEventRow[]>;
  done(id: string, at: Date): Promise<void>;
  retryLater(id: string, attempts: number, nextAttemptAt: Date, error: string): Promise<void>;
  giveUp(id: string, attempts: number, error: string, at: Date): Promise<void>;
  counts(now: Date): Promise<OutboxCounts>;
}

export interface AuditLogRepository {
  record(entry: AuditEntry): Promise<void>;
}

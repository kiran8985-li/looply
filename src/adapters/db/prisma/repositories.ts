/**
 * Prisma implementations of the repository ports. Swapping Prisma or Supabase for something else
 * means rewriting this file and nothing above it (CLAUDE.md section 4).
 */

import type { Campaign, CardStatus, CalendarDate, Visit } from "@/domain/types";
import { ERASED_NAME } from "@/domain/erasure";
import type { TenantSummary } from "@/domain/platform-admin";
import { pickCurrentCampaign } from "@/domain/services/next-campaign";
import { walletRevokeKey } from "@/domain/outbox";
import { WALLET_REVOKE } from "@/domain/services/wallet-push";
import { cardCodePrefix, publicCardCode } from "@/domain/registration";
import type {
  TenantBranding,
  TenantBrandingInput,
  EraseCustomerInput,
  EraseCustomerResult,
  ApprovalWrite,
  AuditEntry,
  AuditLogRepository,
  CampaignRepository,
  CampaignUpdate,
  CardRepository,
  CustomerExportRow,
  HealthReport,
  LedgerRepository,
  LedgerRow,
  OutboxCounts,
  OutboxEventRow,
  OutboxRepository,
  RedemptionRepository,
  RedemptionRow,
  RedemptionWrite,
  HealthRepository,
  StaffRepository,
  StaffRow,
  TenantScope,
  VisitExportRow,
  CardView,
  RegistrationInput,
  RegistrationResult,
  RegistrationStore,
  TenantCreated,
  TenantSignUp,
  TenantStore,
  VisitRepository,
  ActivityEntry,
  CustomerSummary,
  DashboardRepository,
  TodayTotals,
} from "@/ports/repositories";
import { prisma } from "./client";
import { toCampaign, toCard, toOrganisation, toVenue, toVisit } from "./mappers";

const cardInclude = {
  customer: true,
  campaign: { include: { venue: { include: { organisation: true } } } },
  visits: { orderBy: { requestedAt: "asc" } },
  redemptions: { orderBy: { redeemedAt: "desc" }, include: { staff: true } },
} as const;

/**
 * The Prisma `where` that confines a card (and anything reached through it) to one tenant.
 * Every staff-facing query starts from this, so the scope cannot be forgotten.
 */
function cardsInTenant(scope: TenantScope) {
  return { campaign: { venue: { organisationId: scope.organisationId } } };
}

type CardRow = {
  id: string;
  publicCode: string;
  token: string;
  completedAt: Date | null;
  redemptions: Array<{
    id: string;
    rewardLabel: string;
    stampsUsed: number;
    completedAt: Date;
    redeemedAt: Date;
    staff: { name: string } | null;
  }>;
  status: CardView["card"]["status"];
  stamps: number;
  customer: { id: string; fullName: string; erasedAt: Date | null };
  campaign: Parameters<typeof toCampaign>[0] & {
    venue: Parameters<typeof toVenue>[0] & { organisation: Parameters<typeof toOrganisation>[0] };
  };
  visits: Parameters<typeof toVisit>[0][];
};

function toCardView(row: CardRow): CardView {
  const visits = row.visits.map(toVisit);
  return {
    organisation: toOrganisation(row.campaign.venue.organisation),
    card: toCard(row),
    completedAt: row.completedAt,
    redemptions: row.redemptions.map((r) => ({
      id: r.id,
      rewardLabel: r.rewardLabel,
      stampsUsed: r.stampsUsed,
      completedAt: r.completedAt,
      redeemedAt: r.redeemedAt,
      staffName: r.staff?.name ?? null,
    })),
    cardToken: row.token,
    campaign: toCampaign(row.campaign),
    venue: toVenue(row.campaign.venue),
    customer: {
      id: row.customer.id,
      fullName: row.customer.fullName,
      erasedAt: row.customer.erasedAt,
    },
    visits,
    approvedDates: visits
      .filter((v) => v.status === "approved" && v.approvedDate !== null)
      .map((v) => v.approvedDate as string),
  };
}

export class PrismaCampaignRepository implements CampaignRepository {
  async currentForVenue(slug: string) {
    const venue = await prisma.venue.findUnique({
      where: { slug },
      // Every campaign, not the newest: "current" is the one running NOW, and picking by start
      // date alone let a campaign scheduled for next month take over the counter today.
      include: { organisation: true, campaigns: { orderBy: { startsAt: "desc" } } },
    });
    if (!venue) return null;
    const campaign = pickCurrentCampaign(venue.campaigns.map(toCampaign), new Date());
    if (!campaign) return null;
    return {
      organisation: toOrganisation(venue.organisation),
      venue: toVenue(venue),
      campaign,
    };
  }

  /** Every campaign this venue has run, newest first. For the screen that starts the next one. */
  async allForVenue(scope: TenantScope, venueId: string): Promise<Campaign[]> {
    const rows = await prisma.campaign.findMany({
      where: { venueId, venue: { organisationId: scope.organisationId } },
      orderBy: { startsAt: "desc" },
    });
    return rows.map(toCampaign);
  }

  async createForVenue(
    scope: TenantScope,
    venueId: string,
    input: {
      name: string;
      startsAt: Date;
      endsAt: Date;
      stampCount: number;
      rewardLabel: string | null;
    },
  ): Promise<{ ok: boolean }> {
    // The venue is looked up inside the caller's scope first, so a venue id from another
    // tenant creates nothing rather than being trusted because a session came with it.
    const venue = await prisma.venue.findFirst({
      where: { id: venueId, organisationId: scope.organisationId },
      select: { id: true },
    });
    if (!venue) return { ok: false };

    await prisma.campaign.create({
      data: {
        venueId: venue.id,
        name: input.name,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        stampCount: input.stampCount,
        // Plain numbered labels to begin with; the Campaign screen edits them afterwards.
        stampLabels: Array.from({ length: input.stampCount }, (_, i) => `Stamp ${i + 1}`),
        rewardLabel: input.rewardLabel,
      },
    });
    return { ok: true };
  }

  async highestStampsHeld(scope: TenantScope, campaignId: string): Promise<number> {
    const top = await prisma.card.findFirst({
      where: { campaignId, ...cardsInTenant(scope) },
      orderBy: { stamps: "desc" },
      select: { stamps: true },
    });
    return top?.stamps ?? 0;
  }

  async update(scope: TenantScope, input: CampaignUpdate): Promise<void> {
    // updateMany, not update: a campaign outside the caller's tenant matches nothing and the
    // write is a no-op rather than a cross-tenant edit.
    const updated = await prisma.campaign.updateMany({
      where: { id: input.campaignId, venue: { organisationId: scope.organisationId } },
      data: {
        name: input.name,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        stampCount: input.stampCount,
        stampLabels: input.stampLabels,
        rewardLabel: input.rewardLabel,
        rewardExpiryDays: input.rewardExpiryDays,
      },
    });
    if (updated.count !== 1) {
      throw new Error("That campaign does not belong to this organisation.");
    }
  }
}

export class PrismaCardRepository implements CardRepository {
  async findByToken(token: string): Promise<CardView | null> {
    const row = await prisma.card.findUnique({ where: { token }, include: cardInclude });
    return row ? toCardView(row as unknown as CardRow) : null;
  }

  async findByTokenInTenant(scope: TenantScope, token: string): Promise<CardView | null> {
    const row = await prisma.card.findFirst({
      where: { token, ...cardsInTenant(scope) },
      include: cardInclude,
    });
    return row ? toCardView(row as unknown as CardRow) : null;
  }

  async findByCardId(scope: TenantScope, cardId: string): Promise<CardView | null> {
    // findFirst with the tenant in the where, not findUnique by id: an id from another tenant
    // simply does not match.
    const row = await prisma.card.findFirst({
      where: { id: cardId, ...cardsInTenant(scope) },
      include: cardInclude,
    });
    return row ? toCardView(row as unknown as CardRow) : null;
  }

  /** Platform-internal: see the port. Deliberately has no tenant filter. */
  async findByCardIdAcrossTenants(cardId: string): Promise<CardView | null> {
    const row = await prisma.card.findUnique({ where: { id: cardId }, include: cardInclude });
    return row ? toCardView(row as unknown as CardRow) : null;
  }

  async findByPublicCode(scope: TenantScope, publicCode: string): Promise<CardView | null> {
    const row = await prisma.card.findFirst({
      where: { publicCode, ...cardsInTenant(scope) },
      include: cardInclude,
    });
    return row ? toCardView(row as unknown as CardRow) : null;
  }

  /**
   * Erase the customer behind a card.
   *
   * Everything that identifies a person goes; everything that records what the venue did stays.
   * The ledger is not touched at all — it holds card ids, amounts and dates, and its triggers
   * would refuse anyway, which is exactly why it is safe to leave alone.
   */
  async eraseCustomer(
    scope: TenantScope,
    input: EraseCustomerInput,
  ): Promise<EraseCustomerResult> {
    return prisma.$transaction(async (tx) => {
      const card = await tx.card.findFirst({
        where: { id: input.cardId, ...cardsInTenant(scope) },
        include: { customer: true },
      });
      if (!card) return { ok: false as const, code: "not_found" as const };
      if (card.customer.erasedAt) return { ok: false as const, code: "already_erased" as const };

      /**
       * Every row that is THIS PERSON at THIS TENANT, not just the one behind the card that
       * happened to be on screen.
       *
       * Registration matches a returning customer by campaign and mobile, so somebody who
       * collected on last year's card and again on this one has a separate row for each, and
       * each holds their name and their number. Erasing one and stopping would leave the venue
       * holding exactly what it had just been asked to destroy, while telling the manager it
       * was done.
       *
       * The mobile is what identifies them, which is why this reads it before destroying it.
       * A row already erased has no mobile, so it cannot be caught up in somebody else's
       * erasure by accident.
       */
      const people = card.customer.mobile
        ? await tx.customer.findMany({
            where: {
              mobile: card.customer.mobile,
              erasedAt: null,
              cards: { some: cardsInTenant(scope) },
            },
            select: { id: true },
          })
        : [{ id: card.customerId }];

      const ids = people.map((person) => person.id);

      // Rule 12, on the one action that cannot be taken back. A row whose cards reach outside
      // this tenant is somebody else's data as well as ours, so nothing is erased at all.
      const elsewhere = await tx.card.count({
        where: { customerId: { in: ids }, NOT: cardsInTenant(scope) },
      });
      if (elsewhere > 0) return { ok: false as const, code: "shared_with_another_tenant" as const };

      await tx.customer.updateMany({
        where: { id: { in: ids } },
        data: { fullName: ERASED_NAME, mobile: null, erasedAt: input.at },
      });

      // Every card of theirs, not only the one clicked: each token is a live way back in.
      const cards = await tx.card.findMany({
        where: { customerId: { in: ids } },
        select: { id: true },
      });
      for (const owned of cards) {
        await tx.card.update({
          where: { id: owned.id },
          // A fresh token each, never the same one twice: two cards sharing a token could not
          // both be served, and the unique index would refuse the second anyway.
          data: { token: input.deadToken(owned.id) },
        });
      }

      const devices = await tx.appleDevice.deleteMany({
        where: { cardId: { in: cards.map((owned) => owned.id) } },
      });

      for (const wallet of input.revokeWallets) {
        for (const owned of cards) {
          await tx.outboxEvent.create({
            data: {
              type: WALLET_REVOKE,
              dedupeKey: walletRevokeKey(owned.id, wallet),
              payload: { cardId: owned.id, wallet },
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          staffId: input.staffId,
          action: "customer_erased",
          targetType: "card",
          targetId: card.publicCode,
          // How much was covered, never the name or number just destroyed.
          details: {
            stamps: card.stamps,
            cardsErased: cards.length,
            devicesRemoved: devices.count,
          },
          at: input.at,
        },
      });

      return {
        ok: true as const,
        cardCode: card.publicCode,
        cardsErased: cards.length,
        devicesRemoved: devices.count,
      };
    });
  }
}

export class PrismaStaffRepository implements StaffRepository {
  async authUserIdOf(scope: TenantScope, staffId: string): Promise<string | null> {
    const row = await prisma.staff.findFirst({
      where: { id: staffId, organisationId: scope.organisationId },
      select: { authUserId: true },
    });
    return row?.authUserId ?? null;
  }

  async list(scope: TenantScope): Promise<StaffRow[]> {
    const rows = await prisma.staff.findMany({
      where: { organisationId: scope.organisationId },
      include: { venue: true },
      orderBy: [{ role: "asc" }, { name: "asc" }],
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      venueId: row.venueId,
      venueName: row.venue.name,
      createdAt: row.createdAt,
    }));
  }

  async add(
    scope: TenantScope,
    input: { name: string; email: string; role: "staff" | "manager"; venueId: string; authUserId: string },
  ): Promise<StaffRow> {
    // The venue must be this tenant's own; the database trigger refuses a mismatch as well.
    const venue = await prisma.venue.findFirst({
      where: { id: input.venueId, organisationId: scope.organisationId },
    });
    if (!venue) throw new Error("That venue does not belong to this organisation.");

    const row = await prisma.staff.create({
      data: {
        authUserId: input.authUserId,
        name: input.name,
        email: input.email,
        role: input.role,
        organisationId: scope.organisationId,
        venueId: venue.id,
      },
      include: { venue: true },
    });
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      venueId: row.venueId,
      venueName: row.venue.name,
      createdAt: row.createdAt,
    };
  }

  async setRole(scope: TenantScope, staffId: string, role: "staff" | "manager"): Promise<void> {
    const updated = await prisma.staff.updateMany({
      where: { id: staffId, organisationId: scope.organisationId },
      data: { role },
    });
    if (updated.count !== 1) throw new Error("That person is not in this organisation.");
  }

  async remove(scope: TenantScope, staffId: string): Promise<void> {
    const removed = await prisma.staff.deleteMany({
      where: { id: staffId, organisationId: scope.organisationId },
    });
    if (removed.count !== 1) throw new Error("That person is not in this organisation.");
  }

  /**
   * Unscoped on purpose: the email column is unique across the whole platform, so a clash with
   * ANOTHER tenant's account must be caught here rather than surfacing as a database error.
   * It answers yes or no and reveals nothing about whose account it is.
   */
  async emailTakenAnywhere(email: string): Promise<boolean> {
    return (await prisma.staff.count({ where: { email: email.toLowerCase() } })) > 0;
  }

  async venues(scope: TenantScope): Promise<Array<{ id: string; name: string }>> {
    const rows = await prisma.venue.findMany({
      where: { organisationId: scope.organisationId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
    return rows;
  }
}

export class PrismaHealthRepository implements HealthRepository {
  async check(): Promise<HealthReport> {
    let databaseOk = false;
    let databaseDetail = "";
    let appliedMigrations = 0;
    let latestMigration: string | null = null;
    let pendingWalletPushes = 0;
    let ledgerMismatches = 0;
    let ledgerEntries = 0;
    let outboxPending = 0;
    let outboxDueNow = 0;
    let outboxFailed = 0;

    try {
      const rows = await prisma.$queryRaw<Array<{ migration_name: string }>>`
        SELECT migration_name FROM _prisma_migrations
        WHERE finished_at IS NOT NULL ORDER BY finished_at DESC`;
      databaseOk = true;
      appliedMigrations = rows.length;
      latestMigration = rows[0]?.migration_name ?? null;
      const now = new Date();
      outboxPending = await prisma.outboxEvent.count({ where: { status: "pending" } });
      outboxDueNow = await prisma.outboxEvent.count({
        where: { status: "pending", availableAt: { lte: now } },
      });
      outboxFailed = await prisma.outboxEvent.count({ where: { status: "failed" } });
      pendingWalletPushes = outboxPending;

      // The ledger is the record; cards.stamps is a cache of it. If the two ever disagree,
      // something wrote a stamp outside a transaction that also wrote its movement, and the
      // sooner someone knows the better.
      const mismatch = await prisma.$queryRaw<Array<{ count: bigint }>>`
        SELECT count(*) AS count FROM (
          SELECT c."id"
            FROM "cards" c
            LEFT JOIN (
              SELECT "card_id", SUM("delta") AS total FROM "stamp_ledger" GROUP BY "card_id"
            ) l ON l."card_id" = c."id"
           WHERE c."stamps" <> COALESCE(l.total, 0)
        ) disagreeing`;
      ledgerMismatches = Number(mismatch[0]?.count ?? 0);
      ledgerEntries = await prisma.stampLedgerEntry.count();
      databaseDetail = "Connected.";
    } catch (error) {
      // The message can name a host, never a password: the connection string is not echoed.
      databaseDetail = error instanceof Error ? error.message.split("\n")[0] ?? "Unreachable." : "Unreachable.";
      databaseDetail = databaseDetail.slice(0, 160);
    }

    return {
      databaseOk,
      databaseDetail,
      appliedMigrations,
      latestMigration,
      pendingWalletPushes,
      ledgerMismatches,
      ledgerEntries,
      outboxPending,
      outboxDueNow,
      outboxFailed,
    };
  }
}

export class PrismaTenantStore implements TenantStore {
  /**
   * The platform overview. Unscoped by necessity, and narrow by design.
   *
   * Every field here is a count or a setting. The query deliberately selects no customer row,
   * no mobile, no token and no card code: an operator does not need a tenant's customer list
   * to run the platform, and the tenant's customers never agreed to that.
   */
  async summariesAcrossTenants(now: Date): Promise<TenantSummary[]> {
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const organisations = await prisma.organisation.findMany({
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        sector: true,
        createdAt: true,
        _count: { select: { venues: true, staff: true } },
        venues: {
          select: {
            campaigns: {
              orderBy: { endsAt: "desc" },
              take: 1,
              select: { name: true, endsAt: true, _count: { select: { cards: true } } },
            },
          },
        },
      },
    });

    // Counted in two grouped queries rather than per tenant in a loop, so the page does not
    // get slower with every business that signs up.
    const [cardCounts, stampCounts] = await Promise.all([
      prisma.card.groupBy({
        by: ["campaignId"],
        _count: { _all: true },
      }),
      prisma.stampLedgerEntry.groupBy({
        by: ["cardId"],
        where: { kind: "stamp", at: { gte: thirtyDaysAgo } },
        _count: { _all: true },
      }),
    ]);

    // Which campaign and card belongs to which tenant, in one pass each.
    const [campaignOwner, cardOwner] = await Promise.all([
      prisma.campaign.findMany({ select: { id: true, venue: { select: { organisationId: true } } } }),
      prisma.card.findMany({
        select: { id: true, campaign: { select: { venue: { select: { organisationId: true } } } } },
      }),
    ]);

    const cardsByOrg = new Map<string, number>();
    const campaignToOrg = new Map(campaignOwner.map((row) => [row.id, row.venue.organisationId]));
    for (const row of cardCounts) {
      const org = campaignToOrg.get(row.campaignId);
      if (org) cardsByOrg.set(org, (cardsByOrg.get(org) ?? 0) + row._count._all);
    }

    const stampsByOrg = new Map<string, number>();
    const cardToOrg = new Map(
      cardOwner.map((row) => [row.id, row.campaign.venue.organisationId]),
    );
    for (const row of stampCounts) {
      const org = cardToOrg.get(row.cardId);
      if (org) stampsByOrg.set(org, (stampsByOrg.get(org) ?? 0) + row._count._all);
    }

    return organisations.map((organisation) => {
      // The campaign that runs latest, across all of this tenant's venues: what the overview
      // means by "their card".
      const latest = organisation.venues
        .flatMap((venue) => venue.campaigns)
        .sort((a, b) => b.endsAt.getTime() - a.endsAt.getTime())[0];

      return {
        organisationId: organisation.id,
        organisationName: organisation.name,
        sector: organisation.sector,
        createdAt: organisation.createdAt,
        venues: organisation._count.venues,
        staff: organisation._count.staff,
        cards: cardsByOrg.get(organisation.id) ?? 0,
        recentStamps: stampsByOrg.get(organisation.id) ?? 0,
        campaignEndsAt: latest?.endsAt ?? null,
        campaignName: latest?.name ?? null,
      };
    });
  }

  async branding(scope: TenantScope, venueId: string): Promise<TenantBranding | null> {
    const [row, venue] = await Promise.all([
      prisma.organisation.findUnique({
        where: { id: scope.organisationId },
        select: {
          name: true,
          sector: true,
          brandInk: true,
          brandAccent: true,
          logoUri: true,
          disclaimer: true,
        },
      }),
      prisma.venue.findFirst({
        where: { id: venueId, organisationId: scope.organisationId },
        select: { timeZone: true, countryCode: true },
      }),
    ]);
    if (!row || !venue) return null;
    return {
      organisationName: row.name,
      venueTimeZone: venue.timeZone,
      venueCountryCode: venue.countryCode,
      sector: row.sector,
      brandInk: row.brandInk,
      brandAccent: row.brandAccent,
      logoUri: row.logoUri,
      disclaimer: row.disclaimer,
    };
  }

  async saveBranding(scope: TenantScope, input: TenantBrandingInput): Promise<void> {
    // Scoped by id, so this can only ever write the caller's own organisation. The sector is
    // not among the fields: what kind of business a tenant is is not a setting (CLAUDE.md
    // section 1), and leaving it out means no future call site can pass one by accident.
    await prisma.organisation.update({
      where: { id: scope.organisationId },
      data: {
        name: input.organisationName,
        brandInk: input.brandInk,
        brandAccent: input.brandAccent,
        logoUri: input.logoUri,
        disclaimer: input.disclaimer,
      },
    });
  }

  async saveVenueSettings(
    scope: TenantScope,
    venueId: string,
    input: { timeZone: string; countryCode: string },
  ): Promise<void> {
    // updateMany with both ids in the where: a venue id from another tenant simply matches
    // nothing, rather than being trusted because it arrived with a signed-in session.
    await prisma.venue.updateMany({
      where: { id: venueId, organisationId: scope.organisationId },
      data: { timeZone: input.timeZone, countryCode: input.countryCode },
    });
  }

  async takenOrganisationSlugs(): Promise<string[]> {
    const rows = await prisma.organisation.findMany({ select: { slug: true } });
    return rows.map((row) => row.slug);
  }

  async takenVenueSlugs(): Promise<string[]> {
    const rows = await prisma.venue.findMany({ select: { slug: true } });
    return rows.map((row) => row.slug);
  }

  async emailTaken(email: string): Promise<boolean> {
    return (await prisma.staff.count({ where: { email } })) > 0;
  }

  /**
   * A whole tenant in one transaction. If any part fails, the business is not half-created with
   * a venue but no campaign, or a manager who cannot sign in.
   */
  async create(input: TenantSignUp): Promise<TenantCreated> {
    return prisma.$transaction(async (tx) => {
      const organisation = await tx.organisation.create({
        data: {
          name: input.organisationName,
          slug: input.organisationSlug,
          sector: input.sector,
          disclaimer: input.disclaimer,
        },
      });
      const venue = await tx.venue.create({
        data: {
          organisationId: organisation.id,
          name: input.venueName,
          slug: input.venueSlug,
          timeZone: input.timeZone,
        },
      });
      const campaign = await tx.campaign.create({
        data: {
          venueId: venue.id,
          name: input.campaignName,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          stampCount: input.stampCount,
          stampLabels: input.stampLabels,
        },
      });
      const staff = await tx.staff.create({
        data: {
          authUserId: input.authUserId,
          name: input.managerName,
          email: input.managerEmail,
          role: "manager",
          organisationId: organisation.id,
          venueId: venue.id,
        },
      });
      return {
        organisationId: organisation.id,
        venueId: venue.id,
        venueSlug: venue.slug,
        campaignId: campaign.id,
        staffId: staff.id,
      };
    });
  }
}

export class PrismaRegistrationStore implements RegistrationStore {
  /**
   * Customer, card and the first pending visit in one transaction. Two taps of the registration
   * tag within the same second therefore cannot make two cards: the second one finds the first.
   */
  async register(input: RegistrationInput): Promise<RegistrationResult> {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.card.findFirst({
        where: { campaignId: input.campaignId, customer: { mobile: input.mobile } },
        include: { visits: { orderBy: { requestedAt: "asc" }, take: 1 } },
      });
      if (existing) {
        return {
          customerId: existing.customerId,
          cardId: existing.id,
          publicCode: existing.publicCode,
          token: existing.token,
          firstVisitId: existing.visits[0]?.id ?? null,
          existing: true,
        };
      }

      const customer = await tx.customer.create({
        data: { fullName: input.fullName, mobile: input.mobile, consentAt: input.consentAt },
      });

      /**
       * The next number for this prefix, allocated atomically.
       *
       * Counting the cards in this campaign is what used to happen, and it collided three
       * ways: a venue's SECOND campaign began at one again, two venues whose names start with
       * the same three letters shared a prefix, and two people registering at the same moment
       * both counted the same total. One upsert takes a row lock and hands out each number
       * exactly once.
       */
      const prefix = cardCodePrefix(input.venueSlug);
      const allocated = await tx.$queryRaw<Array<{ used: number }>>`
        INSERT INTO card_code_counters ("prefix", "used")
        VALUES (${prefix}, 1)
        ON CONFLICT ("prefix") DO UPDATE SET "used" = card_code_counters."used" + 1
        RETURNING "used"
      `;
      const sequence = allocated[0]?.used ?? 1;
      const card = await tx.card.create({
        data: {
          customerId: customer.id,
          campaignId: input.campaignId,
          publicCode: publicCardCode(input.venueSlug, sequence),
          token: input.token,
        },
      });

      // Owner decision: registration counts as visit 1. It is still only a *pending* visit —
      // rule 1 says no stamp without a staff decision.
      const firstVisit = input.firstVisitSource
        ? await tx.visit.create({
            data: { cardId: card.id, source: input.firstVisitSource, requestedAt: new Date() },
          })
        : null;

      return {
        customerId: customer.id,
        cardId: card.id,
        publicCode: card.publicCode,
        token: card.token,
        firstVisitId: firstVisit?.id ?? null,
        existing: false,
      };
    });
  }
}

export class PrismaVisitRepository implements VisitRepository {
  async createPending(input: { cardId: string; source: Visit["source"]; requestedAt: Date }): Promise<Visit> {
    const row = await prisma.visit.create({ data: input });
    return toVisit(row);
  }

  async byId(scope: TenantScope, visitId: string): Promise<Visit | null> {
    const row = await prisma.visit.findFirst({
      where: { id: visitId, card: cardsInTenant(scope) },
    });
    return row ? toVisit(row) : null;
  }

  async pending(scope: TenantScope, venueSlug: string, notBefore: Date) {
    const rows = await prisma.visit.findMany({
      where: {
        status: "pending",
        // The same window the approval rule uses. A tap older than this is not somebody
        // standing at the counter, and offering it would only produce a refusal.
        requestedAt: { gte: notBefore },
        card: { campaign: { venue: { slug: venueSlug, organisationId: scope.organisationId } } },
      },
      orderBy: { requestedAt: "asc" },
      include: { card: { include: cardInclude } },
    });
    return rows.map((row) => ({
      visit: toVisit(row),
      card: toCardView(row.card as unknown as CardRow),
    }));
  }

  async lapsedToday(
    scope: TenantScope,
    venueSlug: string,
    input: { since: Date; notBefore: Date },
  ): Promise<number> {
    return prisma.visit.count({
      where: {
        status: "pending",
        requestedAt: { gte: input.since, lt: input.notBefore },
        card: { campaign: { venue: { slug: venueSlug, organisationId: scope.organisationId } } },
      },
    });
  }

  /**
   * Rule 5: the approval and the stamp increment commit together, so a double tap cannot add two
   * stamps. The database has the last word — the partial unique index on (card_id, approved_date)
   * fails the second transaction even if two instances race here.
   */
  async approve(write: ApprovalWrite): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.visit.updateMany({
        where: { id: write.visitId, status: "pending" },
        data: {
          status: "approved",
          staffId: write.staffId,
          idChecked: write.idChecked,
          decidedAt: write.decidedAt,
          approvedDate: new Date(`${write.approvedDate}T00:00:00Z`),
        },
      });
      if (updated.count !== 1) {
        throw new Error("This check-in has already been decided.");
      }
      const visit = await tx.visit.findUniqueOrThrow({ where: { id: write.visitId } });
      await tx.card.update({
        where: { id: visit.cardId },
        data: {
          stamps: write.stamps,
          status: write.cardStatus,
          // Only written on the approval that fills the card; a later stamp leaves it alone.
          ...(write.completedAt ? { completedAt: write.completedAt } : {}),
        },
      });
      // The movement joins the same transaction as the count it explains, so the two can never
      // disagree. A trigger checks the running balance follows from the entry before it.
      await tx.stampLedgerEntry.create({
        data: {
          cardId: visit.cardId,
          delta: 1,
          balanceAfter: write.stamps,
          kind: "stamp",
          visitId: visit.id,
          staffId: write.staffId,
          localDate: new Date(`${write.approvedDate}T00:00:00Z`),
          at: write.decidedAt,
        },
      });
    });
  }

  async reject(input: { visitId: string; staffId: string; decidedAt: Date; reason: string | null }): Promise<void> {
    const updated = await prisma.visit.updateMany({
      where: { id: input.visitId, status: "pending" },
      data: { status: "rejected", staffId: input.staffId, decidedAt: input.decidedAt, reason: input.reason },
    });
    if (updated.count !== 1) throw new Error("This check-in has already been decided.");
  }

  /** Rule 6: the void and the stamp coming off commit together. */
  async voidStamp(input: {
    visitId: string;
    staffId: string;
    decidedAt: Date;
    reason: string;
    stamps: number;
    cardStatus: CardStatus;
  }): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.visit.updateMany({
        where: { id: input.visitId, status: "approved" },
        data: {
          status: "voided",
          staffId: input.staffId,
          decidedAt: input.decidedAt,
          reason: input.reason,
          // Frees the London day again, so a correct stamp can be given in its place.
          approvedDate: null,
        },
      });
      if (updated.count !== 1) throw new Error("Only an approved visit can be voided.");
      const visit = await tx.visit.findUniqueOrThrow({ where: { id: input.visitId } });
      await tx.card.update({
        where: { id: visit.cardId },
        data: { stamps: input.stamps, status: input.cardStatus },
      });
      // A correction is a new entry. The original stamp stays in the ledger exactly as it was.
      await tx.stampLedgerEntry.create({
        data: {
          cardId: visit.cardId,
          delta: -1,
          balanceAfter: input.stamps,
          kind: "reversal",
          visitId: visit.id,
          staffId: input.staffId,
          reason: input.reason,
          at: input.decidedAt,
        },
      });
    });
  }
}

export class PrismaDashboardRepository implements DashboardRepository {
  async exportCustomers(scope: TenantScope, venueSlug: string): Promise<CustomerExportRow[]> {
    const rows = await prisma.card.findMany({
      where: { campaign: { venue: { slug: venueSlug, organisationId: scope.organisationId } } },
      orderBy: { publicCode: "asc" },
      include: {
        customer: { include: { registeredBy: { select: { name: true } } } },
        visits: { where: { status: "approved" }, orderBy: { decidedAt: "desc" }, take: 1 },
      },
    });
    return rows.map((row) => ({
      cardCode: row.publicCode,
      customerName: row.customer.fullName,
      mobile: row.customer.mobile,
      stamps: row.stamps,
      status: row.status,
      registeredAt: row.createdAt,
      consentAt: row.customer.consentAt,
      consentMethod: row.customer.consentMethod,
      registeredByName: row.customer.registeredBy?.name ?? null,
      lastStampAt: row.visits[0]?.decidedAt ?? null,
    }));
  }

  async exportVisits(scope: TenantScope, venueSlug: string): Promise<VisitExportRow[]> {
    const rows = await prisma.visit.findMany({
      where: {
        card: { campaign: { venue: { slug: venueSlug, organisationId: scope.organisationId } } },
      },
      orderBy: { requestedAt: "asc" },
      include: { staff: true, card: { include: { customer: true } } },
    });
    return rows.map((row) => ({
      cardCode: row.card.publicCode,
      customerName: row.card.customer.fullName,
      source: row.source,
      status: row.status,
      requestedAt: row.requestedAt,
      decidedAt: row.decidedAt,
      approvedDate: row.approvedDate ? row.approvedDate.toISOString().slice(0, 10) : null,
      staffName: row.staff?.name ?? null,
      idChecked: row.idChecked,
      reason: row.reason,
    }));
  }

  async todayTotals(
    scope: TenantScope,
    venueSlug: string,
    londonDate: CalendarDate,
  ): Promise<TodayTotals> {
    const atVenue = {
      campaign: { venue: { slug: venueSlug, organisationId: scope.organisationId } },
    };
    const day = new Date(`${londonDate}T00:00:00Z`);

    const [registeredCustomers, visitsToday, pendingVerifications, completedCards] =
      await Promise.all([
        prisma.card.count({ where: atVenue }),
        prisma.visit.count({ where: { status: "approved", approvedDate: day, card: atVenue } }),
        prisma.visit.count({ where: { status: "pending", card: atVenue } }),
        prisma.card.count({ where: { ...atVenue, status: "completed" } }),
      ]);

    return { registeredCustomers, visitsToday, pendingVerifications, completedCards };
  }

  async activity(scope: TenantScope, venueSlug: string, limit: number): Promise<ActivityEntry[]> {
    const rows = await prisma.visit.findMany({
      where: {
        card: { campaign: { venue: { slug: venueSlug, organisationId: scope.organisationId } } },
      },
      orderBy: [{ decidedAt: "desc" }, { requestedAt: "desc" }],
      take: limit,
      include: { staff: true, card: { include: { customer: true } } },
    });

    return rows.map((row) => ({
      id: row.id,
      at: row.decidedAt ?? row.requestedAt,
      kind:
        row.status === "approved"
          ? ("approved" as const)
          : row.status === "rejected"
            ? ("rejected" as const)
            : row.status === "voided"
              ? ("voided" as const)
              : ("registration" as const),
      cardCode: row.card.publicCode,
      customerName: row.card.customer.fullName,
      staffName: row.staff?.name ?? null,
      idChecked: row.idChecked,
      reason: row.reason,
    }));
  }

  async searchCustomers(
    scope: TenantScope,
    venueSlug: string,
    query: string,
    limit: number,
  ): Promise<CustomerSummary[]> {
    const trimmed = query.trim();
    const rows = await prisma.card.findMany({
      where: {
        campaign: { venue: { slug: venueSlug, organisationId: scope.organisationId } },
        ...(trimmed
          ? {
              OR: [
                { publicCode: { contains: trimmed, mode: "insensitive" as const } },
                { customer: { fullName: { contains: trimmed, mode: "insensitive" as const } } },
                { customer: { mobile: { contains: trimmed.replace(/\s/g, "") } } },
              ],
            }
          : {}),
      },
      orderBy: { updatedAt: "desc" },
      take: limit,
      include: {
        customer: {
          include: {
            // Their other cards here. Counted rather than listed: the screen only needs to
            // say how many erasure would cover.
            cards: { where: cardsInTenant(scope), select: { id: true } },
          },
        },
        campaign: true,
        visits: { orderBy: { requestedAt: "desc" } },
        redemptions: { orderBy: { redeemedAt: "desc" } },
      },
    });

    return rows.map((row) => ({
      cardId: row.id,
      completedAt: row.completedAt,
      rewardRedeemed:
        row.completedAt !== null &&
        row.redemptions.some((r) => r.completedAt.getTime() === row.completedAt?.getTime()),
      cardCode: row.publicCode,
      token: row.token,
      customerName: row.customer.fullName,
      mobile: row.customer.mobile,
      erasedAt: row.customer.erasedAt,
      cardCount: row.customer.cards.length,
      stamps: row.stamps,
      stampCount: row.campaign.stampCount,
      status: row.status,
      pending: row.visits.filter((v) => v.status === "pending").length,
      lastVisitAt: row.visits.find((v) => v.status === "approved")?.decidedAt ?? null,
    }));
  }
}

export class PrismaRedemptionRepository implements RedemptionRepository {
  /** The reward and the emptied card commit together, so one cannot happen without the other. */
  async redeem(scope: TenantScope, write: RedemptionWrite): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const card = await tx.card.findFirst({
        where: { id: write.cardId, ...cardsInTenant(scope) },
      });
      if (!card) throw new Error("That card does not belong to this organisation.");

      // The unique index on (card_id, completed_at) refuses a second reward for the same
      // completion, however many times the button is pressed.
      const created = await tx.redemption.create({
        data: {
          cardId: write.cardId,
          staffId: write.staffId,
          rewardLabel: write.rewardLabel,
          stampsUsed: write.stampsUsed,
          completedAt: write.completedAt,
          redeemedAt: write.redeemedAt,
        },
      });

      await tx.card.update({
        where: { id: write.cardId },
        data: { stamps: write.stampsAfter, status: "active", completedAt: null },
      });
      await tx.stampLedgerEntry.create({
        data: {
          cardId: write.cardId,
          delta: write.stampsAfter - write.stampsUsed,
          balanceAfter: write.stampsAfter,
          kind: "redemption",
          redemptionId: created.id,
          staffId: write.staffId,
          reason: write.rewardLabel,
          at: write.redeemedAt,
        },
      });
    });
  }

  async recent(scope: TenantScope, limit: number): Promise<RedemptionRow[]> {
    const rows = await prisma.redemption.findMany({
      where: { card: cardsInTenant(scope) },
      orderBy: { redeemedAt: "desc" },
      take: limit,
      include: { staff: true },
    });
    return rows.map((r) => ({
      id: r.id,
      rewardLabel: r.rewardLabel,
      stampsUsed: r.stampsUsed,
      completedAt: r.completedAt,
      redeemedAt: r.redeemedAt,
      staffName: r.staff?.name ?? null,
    }));
  }
}

export class PrismaLedgerRepository implements LedgerRepository {
  private rows(limit: number, where: object, order: "asc" | "desc") {
    return prisma.stampLedgerEntry.findMany({
      where,
      orderBy: [{ at: order }, { id: order }],
      take: limit,
      include: { staff: true, card: { include: { customer: true } } },
    });
  }

  private static toRow(row: {
    at: Date;
    delta: number;
    balanceAfter: number;
    kind: "stamp" | "reversal" | "redemption";
    localDate: Date | null;
    reason: string | null;
    staff: { name: string } | null;
    card: { publicCode: string; customer: { fullName: string } };
  }): LedgerRow {
    return {
      at: row.at,
      cardCode: row.card.publicCode,
      customerName: row.card.customer.fullName,
      kind: row.kind,
      delta: row.delta,
      balanceAfter: row.balanceAfter,
      staffName: row.staff?.name ?? null,
      localDate: row.localDate ? row.localDate.toISOString().slice(0, 10) : null,
      reason: row.reason,
    };
  }

  async recent(scope: TenantScope, limit: number): Promise<LedgerRow[]> {
    const rows = await this.rows(limit, { card: cardsInTenant(scope) }, "desc");
    return rows.map(PrismaLedgerRepository.toRow);
  }

  async forExport(scope: TenantScope, venueSlug: string): Promise<LedgerRow[]> {
    const rows = await this.rows(
      20000,
      {
        card: { campaign: { venue: { slug: venueSlug, organisationId: scope.organisationId } } },
      },
      "asc",
    );
    return rows.map(PrismaLedgerRepository.toRow);
  }
}

export class PrismaAuditLogRepository implements AuditLogRepository {
  async record(entry: AuditEntry): Promise<void> {
    await prisma.auditLog.create({
      data: {
        staffId: entry.staffId,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        details: (entry.details ?? {}) as object,
        at: entry.at,
      },
    });
  }
}

export class PrismaOutboxRepository implements OutboxRepository {
  async enqueue(input: {
    type: string;
    dedupeKey: string | null;
    payload: Record<string, unknown>;
  }): Promise<void> {
    try {
      await prisma.outboxEvent.create({
        data: {
          type: input.type,
          dedupeKey: input.dedupeKey,
          payload: input.payload as object,
        },
      });
    } catch (error) {
      // The partial unique index means the same work is already waiting. That is the point of
      // the key, so it is not an error: the pending event will read the current state anyway.
      if (!isUniqueViolation(error)) throw error;
    }
  }

  async claim(limit: number, now: Date): Promise<OutboxEventRow[]> {
    return prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        Array<{ id: string; type: string; payload: unknown; attempts: number }>
      >`
        SELECT "id", "type", "payload", "attempts"
          FROM "outbox_events"
         WHERE "status" = 'pending' AND "available_at" <= ${now}
         ORDER BY "available_at", "created_at"
         LIMIT ${limit}
         FOR UPDATE SKIP LOCKED`;
      return rows.map((row) => ({
        id: row.id,
        type: row.type,
        payload: (row.payload ?? {}) as Record<string, unknown>,
        attempts: row.attempts,
      }));
    });
  }

  async done(id: string, at: Date): Promise<void> {
    await prisma.outboxEvent.update({
      where: { id },
      data: { status: "done", processedAt: at, lastError: null },
    });
  }

  async retryLater(
    id: string,
    attempts: number,
    nextAttemptAt: Date,
    error: string,
  ): Promise<void> {
    await prisma.outboxEvent.update({
      where: { id },
      data: { attempts, availableAt: nextAttemptAt, lastError: error },
    });
  }

  async giveUp(id: string, attempts: number, error: string, at: Date): Promise<void> {
    await prisma.outboxEvent.update({
      where: { id },
      data: { status: "failed", attempts, lastError: error, processedAt: at },
    });
  }

  async counts(now: Date): Promise<OutboxCounts> {
    const [pending, failed, dueNow] = await Promise.all([
      prisma.outboxEvent.count({ where: { status: "pending" } }),
      prisma.outboxEvent.count({ where: { status: "failed" } }),
      prisma.outboxEvent.count({ where: { status: "pending", availableAt: { lte: now } } }),
    ]);
    return { pending, failed, dueNow };
  }
}

/** Prisma's unique-constraint error, without importing its error classes everywhere. */
function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

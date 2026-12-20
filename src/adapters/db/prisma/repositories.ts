/**
 * Prisma implementations of the repository ports. Swapping Prisma or Supabase for something else
 * means rewriting this file and nothing above it (CLAUDE.md section 4).
 */

import type { WalletKind, WalletSyncFailure, WalletSyncQueue } from "@/ports/wallet";
import type { CardStatus, LondonDate, Visit } from "@/domain/types";
import { publicCardCode } from "@/domain/registration";
import type {
  ApprovalWrite,
  AuditEntry,
  AuditLogRepository,
  CampaignRepository,
  CampaignUpdate,
  CardRepository,
  CustomerExportRow,
  VisitExportRow,
  CardView,
  RegistrationInput,
  RegistrationResult,
  RegistrationStore,
  VisitRepository,
  ActivityEntry,
  CustomerSummary,
  DashboardRepository,
  TodayTotals,
} from "@/ports/repositories";
import { prisma } from "./client";
import { toCampaign, toCard, toVenue, toVisit } from "./mappers";

const cardInclude = {
  customer: true,
  campaign: { include: { venue: true } },
  visits: { orderBy: { requestedAt: "asc" } },
} as const;

type CardRow = {
  id: string;
  publicCode: string;
  token: string;
  status: CardView["card"]["status"];
  stamps: number;
  customer: { id: string; fullName: string };
  campaign: Parameters<typeof toCampaign>[0] & { venue: Parameters<typeof toVenue>[0] };
  visits: Parameters<typeof toVisit>[0][];
};

function toCardView(row: CardRow): CardView {
  const visits = row.visits.map(toVisit);
  return {
    card: toCard(row),
    cardToken: row.token,
    campaign: toCampaign(row.campaign),
    venue: toVenue(row.campaign.venue),
    customer: { id: row.customer.id, fullName: row.customer.fullName },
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
      include: { campaigns: { orderBy: { startsAt: "desc" }, take: 1 } },
    });
    const campaign = venue?.campaigns[0];
    if (!venue || !campaign) return null;
    return { venue: toVenue(venue), campaign: toCampaign(campaign) };
  }

  async highestStampsHeld(campaignId: string): Promise<number> {
    const top = await prisma.card.findFirst({
      where: { campaignId },
      orderBy: { stamps: "desc" },
      select: { stamps: true },
    });
    return top?.stamps ?? 0;
  }

  async update(input: CampaignUpdate): Promise<void> {
    await prisma.campaign.update({
      where: { id: input.campaignId },
      data: {
        name: input.name,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        stampCount: input.stampCount,
        stampLabels: input.stampLabels,
      },
    });
  }

  async byId(campaignId: string) {
    const campaign = await prisma.campaign.findUnique({
      where: { id: campaignId },
      include: { venue: true },
    });
    if (!campaign) return null;
    return { venue: toVenue(campaign.venue), campaign: toCampaign(campaign) };
  }
}

export class PrismaCardRepository implements CardRepository {
  async findByToken(token: string): Promise<CardView | null> {
    const row = await prisma.card.findUnique({ where: { token }, include: cardInclude });
    return row ? toCardView(row as unknown as CardRow) : null;
  }

  async findByCardId(cardId: string): Promise<CardView | null> {
    const row = await prisma.card.findUnique({ where: { id: cardId }, include: cardInclude });
    return row ? toCardView(row as unknown as CardRow) : null;
  }

  async findByPublicCode(publicCode: string): Promise<CardView | null> {
    const row = await prisma.card.findUnique({ where: { publicCode }, include: cardInclude });
    return row ? toCardView(row as unknown as CardRow) : null;
  }

  async countForCampaign(campaignId: string): Promise<number> {
    return prisma.card.count({ where: { campaignId } });
  }

  async findForCustomerMobile(campaignId: string, mobile: string): Promise<CardView | null> {
    const row = await prisma.card.findFirst({
      where: { campaignId, customer: { mobile } },
      include: cardInclude,
    });
    return row ? toCardView(row as unknown as CardRow) : null;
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

      const sequence = (await tx.card.count({ where: { campaignId: input.campaignId } })) + 1;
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

  async byId(visitId: string): Promise<Visit | null> {
    const row = await prisma.visit.findUnique({ where: { id: visitId } });
    return row ? toVisit(row) : null;
  }

  async pendingForVenue(venueSlug: string) {
    const rows = await prisma.visit.findMany({
      where: { status: "pending", card: { campaign: { venue: { slug: venueSlug } } } },
      orderBy: { requestedAt: "asc" },
      include: { card: { include: cardInclude } },
    });
    return rows.map((row) => ({
      visit: toVisit(row),
      card: toCardView(row.card as unknown as CardRow),
    }));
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
        data: { stamps: write.stamps, status: write.cardStatus },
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
    });
  }
}

export class PrismaDashboardRepository implements DashboardRepository {
  async exportCustomers(venueSlug: string): Promise<CustomerExportRow[]> {
    const rows = await prisma.card.findMany({
      where: { campaign: { venue: { slug: venueSlug } } },
      orderBy: { publicCode: "asc" },
      include: {
        customer: true,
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
      lastStampAt: row.visits[0]?.decidedAt ?? null,
    }));
  }

  async exportVisits(venueSlug: string): Promise<VisitExportRow[]> {
    const rows = await prisma.visit.findMany({
      where: { card: { campaign: { venue: { slug: venueSlug } } } },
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

  async todayTotals(venueSlug: string, londonDate: LondonDate): Promise<TodayTotals> {
    const atVenue = { campaign: { venue: { slug: venueSlug } } };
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

  async activity(venueSlug: string, limit: number): Promise<ActivityEntry[]> {
    const rows = await prisma.visit.findMany({
      where: { card: { campaign: { venue: { slug: venueSlug } } } },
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

  async searchCustomers(venueSlug: string, query: string, limit: number): Promise<CustomerSummary[]> {
    const trimmed = query.trim();
    const rows = await prisma.card.findMany({
      where: {
        campaign: { venue: { slug: venueSlug } },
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
        customer: true,
        campaign: true,
        visits: { orderBy: { requestedAt: "desc" } },
      },
    });

    return rows.map((row) => ({
      cardId: row.id,
      cardCode: row.publicCode,
      token: row.token,
      customerName: row.customer.fullName,
      mobile: row.customer.mobile,
      stamps: row.stamps,
      stampCount: row.campaign.stampCount,
      status: row.status,
      pending: row.visits.filter((v) => v.status === "pending").length,
      lastVisitAt: row.visits.find((v) => v.status === "approved")?.decidedAt ?? null,
    }));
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

export class PrismaWalletSyncQueue implements WalletSyncQueue {
  async recordFailure(input: { cardId: string; wallet: WalletKind; error: string; at: Date }): Promise<void> {
    await prisma.walletSyncFailure.upsert({
      where: { cardId_wallet: { cardId: input.cardId, wallet: input.wallet } },
      create: {
        cardId: input.cardId,
        wallet: input.wallet,
        lastError: input.error,
        createdAt: input.at,
        lastAttemptAt: input.at,
      },
      update: { attempts: { increment: 1 }, lastError: input.error, lastAttemptAt: input.at },
    });
  }

  async clear(cardId: string, wallet: WalletKind): Promise<void> {
    await prisma.walletSyncFailure.deleteMany({ where: { cardId, wallet } });
  }

  async listPending(limit: number): Promise<WalletSyncFailure[]> {
    const rows = await prisma.walletSyncFailure.findMany({
      orderBy: { lastAttemptAt: "asc" },
      take: limit,
    });
    return rows.map((row) => ({
      cardId: row.cardId,
      wallet: row.wallet as WalletKind,
      attempts: row.attempts,
    }));
  }
}

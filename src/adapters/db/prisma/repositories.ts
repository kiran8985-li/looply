/**
 * Prisma implementations of the repository ports. Swapping Prisma or Supabase for something else
 * means rewriting this file and nothing above it (CLAUDE.md section 4).
 */

import type { Visit } from "@/domain/types";
import { publicCardCode } from "@/domain/registration";
import type {
  ApprovalWrite,
  AuditEntry,
  AuditLogRepository,
  CampaignRepository,
  CardRepository,
  CardView,
  RegistrationInput,
  RegistrationResult,
  RegistrationStore,
  VisitRepository,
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

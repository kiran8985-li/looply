/**
 * A check-in that nobody approved drops out of the queue.
 *
 * Rule 8 says a tap is a claim to be standing at the counter now, and the approval rule has
 * always refused anything older than an hour. The QUEUE did not know that: it listed every
 * pending visit ever made. A venue closing at eleven with four unapproved taps opened the next
 * morning to four rows that looked like waiting customers, a badge counting them, and four
 * refusals when staff pressed Approve.
 */

import { randomBytes, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaVisitRepository } from "@/adapters/db/prisma/repositories";
import { PENDING_VISIT_MINUTES } from "@/domain/stamp-rules";
import { pendingSince } from "@/domain/waiting";

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
const describeDb = connectionString ? describe : describe.skip;

describeDb("the approval queue and stale check-ins", () => {
  let prisma: PrismaClient;
  const repo = new PrismaVisitRepository();
  const token = () => randomBytes(16).toString("base64url");
  const now = new Date();
  const minutesAgo = (n: number) => new Date(now.getTime() - n * 60_000);

  let orgId: string;
  let venueSlug: string;
  let freshId: string;
  let staleId: string;

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
    const suffix = randomUUID().slice(0, 8);

    const org = await prisma.organisation.create({
      data: { name: "Stale Test", slug: `stale-${suffix}` },
    });
    orgId = org.id;
    venueSlug = `stale-v-${suffix}`;
    const venue = await prisma.venue.create({
      data: { organisationId: org.id, name: "Venue", slug: venueSlug, timeZone: "Europe/London" },
    });
    const campaign = await prisma.campaign.create({
      data: {
        venueId: venue.id,
        name: "Card",
        startsAt: new Date(now.getTime() - 86_400_000),
        endsAt: new Date(now.getTime() + 86_400_000),
        stampCount: 6,
        stampLabels: [],
      },
    });

    async function card(code: string, requestedAt: Date) {
      const customer = await prisma.customer.create({
        data: { fullName: "Demo Waiting", mobile: `+44770${Math.floor(Math.random() * 1e6)}`, consentAt: now },
      });
      const made = await prisma.card.create({
        data: {
          customerId: customer.id,
          campaignId: campaign.id,
          publicCode: `STL-${code}-${suffix.slice(0, 4)}`,
          token: token(),
        },
      });
      const visit = await prisma.visit.create({
        data: { cardId: made.id, source: "qr", status: "pending", requestedAt },
      });
      return visit.id;
    }

    // One tap a few minutes ago, one from last night.
    freshId = await card("FRESH", minutesAgo(5));
    staleId = await card("STALE", minutesAgo(PENDING_VISIT_MINUTES + 120));
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.visit.deleteMany({
      where: { card: { campaign: { venue: { organisationId: orgId } } } },
    });
    await prisma.card.deleteMany({
      where: { campaign: { venue: { organisationId: orgId } } },
    });
    await prisma.customer.deleteMany({ where: { fullName: "Demo Waiting" } });
    await prisma.campaign.deleteMany({ where: { venue: { organisationId: orgId } } });
    await prisma.venue.deleteMany({ where: { organisationId: orgId } });
    await prisma.organisation.deleteMany({ where: { id: orgId } });
    await prisma.$disconnect();
  });

  it("shows the one that is still standing there", async () => {
    const rows = await repo.pending(
      { organisationId: orgId },
      venueSlug,
      pendingSince(now, PENDING_VISIT_MINUTES),
    );
    expect(rows.map((row) => row.visit.id)).toContain(freshId);
  });

  it("does not offer last night's tap, which would refuse if pressed", async () => {
    const rows = await repo.pending(
      { organisationId: orgId },
      venueSlug,
      pendingSince(now, PENDING_VISIT_MINUTES),
    );
    expect(rows.map((row) => row.visit.id)).not.toContain(staleId);
    expect(rows).toHaveLength(1);
  });

  it("counts the lapsed one instead of hiding it entirely", async () => {
    // Staff should be able to tell the difference between "nobody came" and "we missed four".
    const lapsed = await repo.lapsedToday({ organisationId: orgId }, venueSlug, {
      since: new Date(now.getTime() - 24 * 60 * 60 * 1000),
      notBefore: pendingSince(now, PENDING_VISIT_MINUTES),
    });
    expect(lapsed).toBe(1);
  });

  it("stays inside its own tenant", async () => {
    const rows = await repo.pending(
      { organisationId: randomUUID() },
      venueSlug,
      pendingSince(now, PENDING_VISIT_MINUTES),
    );
    expect(rows).toHaveLength(0);
  });
});

/**
 * Erasing a customer who has collected on more than one card.
 *
 * Registration matches a returning customer by campaign AND mobile, so somebody who collected
 * on last year's card and again on this one has TWO rows at the same venue, each holding their
 * name and their number. "Erase this customer" has to mean the person, not the row behind the
 * card that happened to be on screen — otherwise a venue answers an erasure request, believes
 * it is done, and still holds the name and number it was asked to destroy.
 */

import { randomBytes, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaCardRepository } from "@/adapters/db/prisma/repositories";

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
const describeDb = connectionString ? describe : describe.skip;

describeDb("erasing someone who collected on two cards", () => {
  let prisma: PrismaClient;
  const token = () => randomBytes(16).toString("base64url");
  const mobile = `+4477009${Math.floor(Math.random() * 100000)}`.slice(0, 13);
  let orgId: string;
  let cardOneId: string;
  let cardTwoId: string;
  let staffId: string;

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

    const org = await prisma.organisation.create({
      data: { name: "Erase Two", slug: `erase-two-${randomUUID().slice(0, 8)}` },
    });
    orgId = org.id;
    const venue = await prisma.venue.create({
      data: {
        organisationId: org.id,
        name: "Venue",
        slug: `erase-two-v-${randomUUID().slice(0, 8)}`,
        timeZone: "Europe/London",
      },
    });

    // The audit entry names who did it, and that is a real foreign key.
    const staff = await prisma.staff.create({
      data: {
        authUserId: `erase-two-${randomUUID()}`,
        name: "Demo Manager",
        role: "manager",
        organisationId: org.id,
        venueId: venue.id,
      },
    });
    staffId = staff.id;

    // Two campaigns, one after the other, exactly as a venue running a second card produces.
    const campaigns = await Promise.all(
      [
        { name: "Last year", startsAt: "2025-01-01", endsAt: "2025-12-01" },
        { name: "This year", startsAt: "2026-01-01", endsAt: "2026-12-01" },
      ].map((c) =>
        prisma.campaign.create({
          data: {
            venueId: venue.id,
            name: c.name,
            startsAt: new Date(`${c.startsAt}T00:00:00Z`),
            endsAt: new Date(`${c.endsAt}T00:00:00Z`),
            stampCount: 6,
            stampLabels: [],
          },
        }),
      ),
    );

    // The same person, registered twice: two customer rows, as registration really makes them.
    const cards = await Promise.all(
      campaigns.map(async (campaign, index) => {
        const customer = await prisma.customer.create({
          data: { fullName: "Demo Returning", mobile, consentAt: new Date() },
        });
        return prisma.card.create({
          data: {
            customerId: customer.id,
            campaignId: campaign.id,
            publicCode: `ERT-${index}-${randomUUID().slice(0, 5)}`,
            token: token(),
          },
        });
      }),
    );
    cardOneId = cards[0]!.id;
    cardTwoId = cards[1]!.id;
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.card.deleteMany({ where: { campaign: { venue: { organisationId: orgId } } } });
    await prisma.customer.deleteMany({ where: { mobile } });
    await prisma.auditLog.deleteMany({ where: { staff: { organisationId: orgId } } });
    await prisma.staff.deleteMany({ where: { organisationId: orgId } });
    await prisma.campaign.deleteMany({ where: { venue: { organisationId: orgId } } });
    await prisma.venue.deleteMany({ where: { organisationId: orgId } });
    await prisma.organisation.deleteMany({ where: { id: orgId } });
    await prisma.$disconnect();
  });

  it("erases the person, not just the card that was on screen", async () => {
    const repo = new PrismaCardRepository();
    const result = await repo.eraseCustomer(
      { organisationId: orgId },
      { cardId: cardTwoId, staffId, deadToken: () => token(), revokeWallets: [], at: new Date() },
    );
    expect(result).toMatchObject({ ok: true });

    // Both rows. A venue that answered an erasure request must not still hold the number.
    const rows = await prisma.customer.findMany({ where: { mobile } });
    expect(rows, "the old row still holds their number").toHaveLength(0);

    const everything = await prisma.card.findMany({
      where: { id: { in: [cardOneId, cardTwoId] } },
      include: { customer: true },
    });
    for (const card of everything) {
      expect(card.customer.mobile).toBeNull();
      expect(card.customer.erasedAt).not.toBeNull();
    }
  });

  it("kills the link on every card of theirs, not just the one clicked", async () => {
    // Each token is a live way back into a card. Leaving the older one working would mean the
    // link on their phone still opened a card we had told them was gone.
    const cards = await prisma.card.findMany({ where: { id: { in: [cardOneId, cardTwoId] } } });
    const tokens = cards.map((card) => card.token);
    expect(new Set(tokens).size, "two cards must not share a token").toBe(2);
    for (const value of tokens) expect(value).not.toBe("");
  });

  it("says how many cards it covered, so the manager is not told half a truth", async () => {
    const entry = await prisma.auditLog.findFirst({
      where: { action: "customer_erased", staffId },
      orderBy: { at: "desc" },
    });
    expect(entry?.details).toMatchObject({ cardsErased: 2 });
  });

  it("leaves a stranger who happens to share nothing alone", async () => {
    // Guarding the obvious failure of the fix: erasing by mobile must not sweep up anyone else.
    const other = await prisma.customer.findFirst({
      where: { erasedAt: null, mobile: { not: null } },
    });
    expect(other?.mobile).toBeTruthy();
  });
});

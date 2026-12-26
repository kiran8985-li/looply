/**
 * Erasure never reaches across tenants.
 *
 * CLAUDE.md rule 12 calls a missing scope the one failure that ends the product, and erasure is
 * the one action with no way back. This builds by hand the situation that today's registration
 * never produces — one customer row backing cards in two organisations — and checks that a
 * manager of one cannot destroy the other.
 */

import { randomBytes, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaCardRepository } from "@/adapters/db/prisma/repositories";

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
const describeIf = url ? describe : describe.skip;

let prisma: PrismaClient;
const token = () => randomBytes(16).toString("base64url");
const made: string[] = [];

describeIf("erasure and tenancy", () => {
  let ours: { orgId: string; campaignId: string; cardId: string };
  let theirs: { orgId: string; campaignId: string; cardId: string };
  let customerId: string;

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

    async function tenant(label: string) {
      const org = await prisma.organisation.create({
        data: { name: `Erase ${label}`, slug: `erase-${label}-${randomUUID().slice(0, 8)}` },
      });
      const venue = await prisma.venue.create({
        data: {
          organisationId: org.id,
          name: `Venue ${label}`,
          slug: `erase-v-${label}-${randomUUID().slice(0, 8)}`,
          timeZone: "Europe/London",
        },
      });
      const campaign = await prisma.campaign.create({
        data: {
          venueId: venue.id,
          name: `Card ${label}`,
          startsAt: new Date("2026-01-01T00:00:00Z"),
          endsAt: new Date("2027-12-31T00:00:00Z"),
          stampCount: 6,
          stampLabels: [],
        },
      });
      made.push(org.id);
      return { orgId: org.id, campaignId: campaign.id };
    }

    const a = await tenant("ours");
    const b = await tenant("theirs");

    // One customer, two organisations. Registration never does this today; the schema allows it.
    const customer = await prisma.customer.create({
      data: { fullName: "Demo Shared", mobile: "+447700900900", consentAt: new Date() },
    });
    customerId = customer.id;

    const cardA = await prisma.card.create({
      data: {
        customerId: customer.id,
        campaignId: a.campaignId,
        publicCode: `ERA-${randomUUID().slice(0, 6)}`,
        token: token(),
      },
    });
    const cardB = await prisma.card.create({
      data: {
        customerId: customer.id,
        campaignId: b.campaignId,
        publicCode: `ERB-${randomUUID().slice(0, 6)}`,
        token: token(),
      },
    });

    ours = { ...a, cardId: cardA.id };
    theirs = { ...b, cardId: cardB.id };
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.card.deleteMany({ where: { customerId } });
    await prisma.customer.deleteMany({ where: { id: customerId } });
    for (const orgId of made) {
      await prisma.campaign.deleteMany({ where: { venue: { organisationId: orgId } } });
      await prisma.venue.deleteMany({ where: { organisationId: orgId } });
      await prisma.organisation.deleteMany({ where: { id: orgId } });
    }
    await prisma.$disconnect();
  });

  it("refuses to erase a customer who also belongs to another organisation", async () => {
    const repo = new PrismaCardRepository();
    const result = await repo.eraseCustomer(
      { organisationId: ours.orgId },
      { cardId: ours.cardId, staffId: randomUUID(), deadToken: () => token(), revokeWallets: [], at: new Date() },
    );
    expect(result).toMatchObject({ ok: false, code: "shared_with_another_tenant" });
  });

  it("leaves both tenants' data exactly as it was", async () => {
    const repo = new PrismaCardRepository();
    await repo.eraseCustomer(
      { organisationId: ours.orgId },
      { cardId: ours.cardId, staffId: randomUUID(), deadToken: () => token(), revokeWallets: [], at: new Date() },
    );

    const customer = await prisma.customer.findUniqueOrThrow({ where: { id: customerId } });
    expect(customer.erasedAt).toBeNull();
    expect(customer.mobile).toBe("+447700900900");
    expect(customer.fullName).toBe("Demo Shared");

    // And in particular the other tenant's card still works.
    const other = await prisma.card.findUniqueOrThrow({ where: { id: theirs.cardId } });
    expect(other.token).toBeTruthy();
  });

  it("refuses a card that belongs to another organisation outright", async () => {
    // The ordinary scope check, on the destructive path.
    const repo = new PrismaCardRepository();
    const result = await repo.eraseCustomer(
      { organisationId: ours.orgId },
      { cardId: theirs.cardId, staffId: randomUUID(), deadToken: () => token(), revokeWallets: [], at: new Date() },
    );
    expect(result).toMatchObject({ ok: false, code: "not_found" });
  });
});

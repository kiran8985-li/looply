/**
 * The same rules, checked against a real PostgreSQL database.
 *
 * The domain tests prove the code refuses; these prove the *database* refuses, which is what
 * protects the stamps if the code is ever wrong (CLAUDE.md section 6).
 *
 * Skipped automatically when no DATABASE_URL is set, so `pnpm test` still passes on a fresh
 * clone with no database.
 */

import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
const describeDb = connectionString ? describe : describe.skip;

describeDb("database-level rules", () => {
  let prisma: PrismaClient;
  let venueId: string;
  let campaignId: string;
  let cardId: string;

  const token = () => randomBytes(16).toString("base64url");

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: connectionString as string }) });
    const suffix = randomUUID().slice(0, 8);
    const venue = await prisma.venue.create({ data: { name: `Test ${suffix}`, slug: `test-${suffix}` } });
    venueId = venue.id;
    const campaign = await prisma.campaign.create({
      data: {
        venueId,
        name: "Test Festive",
        startsAt: new Date("2026-12-26T00:00:00Z"),
        endsAt: new Date("2027-01-03T23:59:59Z"),
        stampCount: 6,
        stampLabels: ["a", "b", "c", "d", "e", "f"],
      },
    });
    campaignId = campaign.id;
    const customer = await prisma.customer.create({
      data: { fullName: "Demo Test", mobile: `+4477009${suffix.slice(0, 5)}`, consentAt: new Date() },
    });
    const card = await prisma.card.create({
      data: { customerId: customer.id, campaignId, publicCode: `TST-${suffix}`, token: token() },
    });
    cardId = card.id;
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.visit.deleteMany({ where: { card: { campaignId } } });
    await prisma.card.deleteMany({ where: { campaignId } });
    await prisma.campaign.deleteMany({ where: { id: campaignId } });
    await prisma.venue.deleteMany({ where: { id: venueId } });
    await prisma.$disconnect();
  });

  it("refuses a second approved visit on the same London day (rule 2)", async () => {
    const day = new Date("2026-12-28T00:00:00Z");
    await prisma.visit.create({
      data: {
        cardId,
        source: "nfc",
        status: "approved",
        decidedAt: new Date("2026-12-28T10:00:00Z"),
        approvedDate: day,
      },
    });

    await expect(
      prisma.visit.create({
        data: {
          cardId,
          source: "qr",
          status: "approved",
          decidedAt: new Date("2026-12-28T20:00:00Z"),
          approvedDate: day,
        },
      }),
    ).rejects.toThrow();
  });

  it("allows an approved visit on the next London day", async () => {
    const visit = await prisma.visit.create({
      data: {
        cardId,
        source: "nfc",
        status: "approved",
        decidedAt: new Date("2026-12-29T10:00:00Z"),
        approvedDate: new Date("2026-12-29T00:00:00Z"),
      },
    });
    expect(visit.status).toBe("approved");
  });

  it("allows many pending and rejected visits on one day", async () => {
    await prisma.visit.create({ data: { cardId, source: "nfc" } });
    await prisma.visit.create({ data: { cardId, source: "nfc" } });
    const rejected = await prisma.visit.create({
      data: { cardId, source: "nfc", status: "rejected", decidedAt: new Date("2026-12-28T11:00:00Z") },
    });
    expect(rejected.status).toBe("rejected");
  });

  it("refuses an approved visit with no London date", async () => {
    await expect(
      prisma.visit.create({
        data: { cardId, source: "nfc", status: "approved", decidedAt: new Date("2026-12-30T10:00:00Z") },
      }),
    ).rejects.toThrow();
  });

  it("refuses an approval outside the campaign window (rule 4)", async () => {
    await expect(
      prisma.visit.create({
        data: {
          cardId,
          source: "nfc",
          status: "approved",
          decidedAt: new Date("2027-02-01T10:00:00Z"),
          approvedDate: new Date("2027-02-01T00:00:00Z"),
        },
      }),
    ).rejects.toThrow();
  });

  it("refuses a void with no reason (rule 6)", async () => {
    await expect(
      prisma.visit.create({
        data: { cardId, source: "nfc", status: "voided", decidedAt: new Date("2026-12-28T12:00:00Z") },
      }),
    ).rejects.toThrow();
  });

  it("refuses more stamps than the campaign allows (rule 3)", async () => {
    await expect(prisma.card.update({ where: { id: cardId }, data: { stamps: 7 } })).rejects.toThrow();
    await expect(prisma.card.update({ where: { id: cardId }, data: { stamps: -1 } })).rejects.toThrow();
    const ok = await prisma.card.update({ where: { id: cardId }, data: { stamps: 6 } });
    expect(ok.stamps).toBe(6);
  });

  it("refuses two cards for the same customer and campaign", async () => {
    const customer = await prisma.customer.create({
      data: { fullName: "Demo Twice", mobile: "+447700900999", consentAt: new Date() },
    });
    await prisma.card.create({
      data: { customerId: customer.id, campaignId, publicCode: `TST-TWICE-1`, token: token() },
    });
    await expect(
      prisma.card.create({
        data: { customerId: customer.id, campaignId, publicCode: `TST-TWICE-2`, token: token() },
      }),
    ).rejects.toThrow();
  });

  it("refuses a campaign whose dates run backwards", async () => {
    await expect(
      prisma.campaign.create({
        data: {
          venueId,
          name: "Backwards",
          startsAt: new Date("2027-01-03T00:00:00Z"),
          endsAt: new Date("2026-12-26T00:00:00Z"),
          stampLabels: [],
        },
      }),
    ).rejects.toThrow();
  });
  it("remembers a failed Wallet push once per card and Wallet, counts repeats, and clears it", async () => {
    const { PrismaWalletSyncQueue } = await import("@/adapters/db/prisma/repositories");
    const queue = new PrismaWalletSyncQueue();
    const at = new Date("2026-12-28T12:00:00Z");

    await queue.recordFailure({ cardId, wallet: "google", error: "down", at });
    await queue.recordFailure({ cardId, wallet: "google", error: "still down", at });
    const mine = (await queue.listPending(500)).filter((f) => f.cardId === cardId);
    expect(mine).toEqual([{ cardId, wallet: "google", attempts: 2 }]);

    await queue.clear(cardId, "google");
    expect((await queue.listPending(500)).filter((f) => f.cardId === cardId)).toEqual([]);
  });
});

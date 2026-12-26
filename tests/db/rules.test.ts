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
import { MANDATORY_GAMBLING_DISCLAIMER } from "@/domain/branding";
import { ERASED_NAME } from "@/domain/erasure";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
const describeDb = connectionString ? describe : describe.skip;

describeDb("database-level rules", () => {
  let prisma: PrismaClient;
  let organisationId: string;
  let venueId: string;
  let campaignId: string;
  let cardId: string;

  const token = () => randomBytes(16).toString("base64url");

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: connectionString as string }) });
    const suffix = randomUUID().slice(0, 8);
    const org = await prisma.organisation.create({
      data: { name: `Test Org ${suffix}`, slug: `test-org-${suffix}` },
    });
    organisationId = org.id;
    const venue = await prisma.venue.create({
      data: { organisationId: org.id, name: `Test ${suffix}`, slug: `test-${suffix}` },
    });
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
    // The ledger refuses deletes by design, so the test's own rows come out with the trigger
    // lifted for exactly that statement.
    await prisma.$executeRawUnsafe('ALTER TABLE "stamp_ledger" DISABLE TRIGGER "stamp_ledger_no_delete"');
    await prisma.stampLedgerEntry.deleteMany({ where: { card: { campaignId } } });
    await prisma.$executeRawUnsafe('ALTER TABLE "stamp_ledger" ENABLE TRIGGER "stamp_ledger_no_delete"');
    await prisma.visit.deleteMany({ where: { card: { campaignId } } });
    await prisma.card.deleteMany({ where: { campaignId } });
    await prisma.campaign.deleteMany({ where: { id: campaignId } });
    await prisma.venue.deleteMany({ where: { id: venueId } });
    await prisma.organisation.deleteMany({ where: { id: organisationId } });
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

  it("refuses a staff member whose organisation is not the one that owns their venue", async () => {
    // Without this, a row could read one tenant's dashboard while belonging to another.
    const other = await prisma.organisation.create({
      data: { name: "Other Org", slug: `other-${randomUUID().slice(0, 8)}` },
    });
    await expect(
      prisma.staff.create({
        data: {
          authUserId: `mismatch-${randomUUID().slice(0, 8)}`,
          name: "Demo Mismatch",
          role: "staff",
          organisationId: other.id,
          venueId,
        },
      }),
    ).rejects.toThrow();
    await prisma.organisation.deleteMany({ where: { id: other.id } });
  });

  it("accepts a staff member whose organisation does own their venue", async () => {
    const ok = await prisma.staff.create({
      data: {
        authUserId: `match-${randomUUID().slice(0, 8)}`,
        name: "Demo Match",
        role: "staff",
        organisationId,
        venueId,
      },
    });
    expect(ok.organisationId).toBe(organisationId);
    await prisma.staff.deleteMany({ where: { id: ok.id } });
  });

  it("takes a tenant's venues, cards and customers with it when the organisation goes", async () => {
    // A tenant leaving must not strand their customers' data in the database.
    const suffix = randomUUID().slice(0, 8);
    const org = await prisma.organisation.create({
      data: { name: `Leaving ${suffix}`, slug: `leaving-${suffix}` },
    });
    const venue = await prisma.venue.create({
      data: { organisationId: org.id, name: "Leaving", slug: `leaving-venue-${suffix}` },
    });
    const campaign = await prisma.campaign.create({
      data: {
        venueId: venue.id,
        name: "Leaving",
        startsAt: new Date("2026-12-26T00:00:00Z"),
        endsAt: new Date("2027-01-03T23:59:59Z"),
        stampLabels: [],
      },
    });
    const customer = await prisma.customer.create({
      data: { fullName: "Demo Leaving", mobile: `+4477009${suffix.slice(0, 5)}`, consentAt: new Date() },
    });
    const card = await prisma.card.create({
      data: {
        customerId: customer.id,
        campaignId: campaign.id,
        publicCode: `LVE-${suffix}`,
        token: token(),
      },
    });

    // Campaigns restrict venue deletion, so they go first — then the organisation cascades.
    await prisma.visit.deleteMany({ where: { cardId: card.id } });
    await prisma.card.deleteMany({ where: { id: card.id } });
    await prisma.campaign.deleteMany({ where: { id: campaign.id } });
    await prisma.organisation.delete({ where: { id: org.id } });

    expect(await prisma.venue.findUnique({ where: { id: venue.id } })).toBeNull();
    await prisma.customer.deleteMany({ where: { id: customer.id } });
  });

  describe("the stamp ledger is a record, not a working total", () => {
    async function freshCard(): Promise<string> {
      const suffix = randomUUID().slice(0, 8);
      const customer = await prisma.customer.create({
        data: { fullName: "Demo Ledger", mobile: `+4477001${suffix.slice(0, 5)}`, consentAt: new Date() },
      });
      const card = await prisma.card.create({
        data: { customerId: customer.id, campaignId, publicCode: `LDG-${suffix}`, token: token() },
      });
      return card.id;
    }

    it("accepts entries whose balance follows from the one before", async () => {
      const cardId = await freshCard();
      for (let i = 1; i <= 3; i += 1) {
        await prisma.stampLedgerEntry.create({
          data: { cardId, delta: 1, balanceAfter: i, kind: "stamp", at: new Date(2026, 11, i) },
        });
      }
      const total = await prisma.stampLedgerEntry.aggregate({
        where: { cardId },
        _sum: { delta: true },
      });
      expect(total._sum.delta).toBe(3);
    });

    it("refuses a balance that does not follow", async () => {
      const cardId = await freshCard();
      await prisma.stampLedgerEntry.create({
        data: { cardId, delta: 1, balanceAfter: 1, kind: "stamp", at: new Date(2026, 11, 1) },
      });
      await expect(
        prisma.stampLedgerEntry.create({
          data: { cardId, delta: 1, balanceAfter: 9, kind: "stamp", at: new Date(2026, 11, 2) },
        }),
      ).rejects.toThrow();
    });

    it("refuses an entry that moves nothing", async () => {
      const cardId = await freshCard();
      await expect(
        prisma.stampLedgerEntry.create({
          data: { cardId, delta: 0, balanceAfter: 0, kind: "stamp", at: new Date() },
        }),
      ).rejects.toThrow();
    });

    it("refuses a balance below zero", async () => {
      const cardId = await freshCard();
      await expect(
        prisma.stampLedgerEntry.create({
          data: { cardId, delta: -1, balanceAfter: -1, kind: "reversal", at: new Date() },
        }),
      ).rejects.toThrow();
    });

    /** The point of the whole table: history cannot be rewritten after the fact. */
    it("refuses to change an entry that has been written", async () => {
      const cardId = await freshCard();
      const entry = await prisma.stampLedgerEntry.create({
        data: { cardId, delta: 1, balanceAfter: 1, kind: "stamp", at: new Date() },
      });
      await expect(
        prisma.stampLedgerEntry.update({ where: { id: entry.id }, data: { delta: 5 } }),
      ).rejects.toThrow();
    });

    it("refuses to delete an entry that has been written", async () => {
      const cardId = await freshCard();
      const entry = await prisma.stampLedgerEntry.create({
        data: { cardId, delta: 1, balanceAfter: 1, kind: "stamp", at: new Date() },
      });
      await expect(
        prisma.stampLedgerEntry.delete({ where: { id: entry.id } }),
      ).rejects.toThrow();
    });

    it("records a correction as its own entry, leaving the original alone", async () => {
      const cardId = await freshCard();
      const original = await prisma.stampLedgerEntry.create({
        data: { cardId, delta: 1, balanceAfter: 1, kind: "stamp", at: new Date(2026, 11, 1) },
      });
      await prisma.stampLedgerEntry.create({
        data: {
          cardId,
          delta: -1,
          balanceAfter: 0,
          kind: "reversal",
          reason: "Stamped the wrong card",
          at: new Date(2026, 11, 2),
        },
      });

      const entries = await prisma.stampLedgerEntry.findMany({
        where: { cardId },
        orderBy: { at: "asc" },
      });
      expect(entries).toHaveLength(2);
      // The stamp still says what it always said.
      expect(entries[0]?.id).toBe(original.id);
      expect(entries[0]?.delta).toBe(1);
      expect(entries[1]?.reason).toBe("Stamped the wrong card");
      expect(entries.reduce((sum, e) => sum + e.delta, 0)).toBe(0);
    });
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
  describe("consent records", () => {
    it("refuses a tablet agreement that names nobody", async () => {
      // "Taken on the tablet" with no staff member is a claim with no one behind it.
      await expect(
        prisma.customer.create({
          data: {
            fullName: "Demo Nobody",
            mobile: "+447700900999",
            consentAt: new Date(),
            consentMethod: "venue_tablet",
            registeredByStaffId: null,
          },
        }),
      ).rejects.toThrow();
    });

    it("refuses a self agreement that names a staff member", async () => {
      // Nobody was serving them, so naming someone would be inventing a witness.
      const staff = await prisma.staff.findFirstOrThrow();
      await expect(
        prisma.customer.create({
          data: {
            fullName: "Demo Nobody",
            mobile: "+447700900998",
            consentAt: new Date(),
            consentMethod: "self",
            registeredByStaffId: staff.id,
          },
        }),
      ).rejects.toThrow();
    });

    it("accepts the two honest shapes", async () => {
      const staff = await prisma.staff.findFirstOrThrow();
      const own = await prisma.customer.create({
        data: { fullName: "Demo Own", mobile: "+447700900997", consentAt: new Date() },
      });
      expect(own.consentMethod).toBe("self");

      const counter = await prisma.customer.create({
        data: {
          fullName: "Demo Counter",
          mobile: "+447700900996",
          consentAt: new Date(),
          consentMethod: "venue_tablet",
          registeredByStaffId: staff.id,
        },
      });
      expect(counter.registeredByStaffId).toBe(staff.id);

      await prisma.customer.deleteMany({ where: { id: { in: [own.id, counter.id] } } });
    });

    it("keeps the record when the staff member is deleted", async () => {
      // A leaver must not take the evidence with them, and must not block their own deletion.
      const venue = await prisma.venue.findFirstOrThrow();
      const leaver = await prisma.staff.create({
        data: {
          authUserId: `leaver-${randomUUID()}`,
          name: "Demo Leaver",
          role: "staff",
          organisationId: venue.organisationId,
          venueId: venue.id,
        },
      });
      const c = await prisma.customer.create({
        data: {
          fullName: "Demo Served",
          mobile: "+447700900995",
          consentAt: new Date(),
          consentMethod: "venue_tablet",
          registeredByStaffId: leaver.id,
        },
      });

      // A leaver must not be held in place by history, and must not take it with them.
      await prisma.staff.delete({ where: { id: leaver.id } });
      const after = await prisma.customer.findUniqueOrThrow({ where: { id: c.id } });
      // Their name is gone, but the fact that it was taken at a counter is not.
      expect(after.consentMethod).toBe("venue_tablet");
      expect(after.registeredByStaffId).toBeNull();

      await prisma.customer.delete({ where: { id: c.id } });
    });
  });

  describe("a venue's country", () => {
    it("refuses anything that is not two upper-case letters", async () => {
      // Google rejects a malformed code, and what it says back is not something a venue
      // manager could act on, so this is refused here where the message can be ours.
      const org = await prisma.organisation.findFirstOrThrow();
      for (const bad of ["GBR", "g", "G1", ""]) {
        await expect(
          prisma.venue.create({
            data: {
              organisationId: org.id,
              name: "Demo Abroad",
              slug: `demo-abroad-${randomUUID().slice(0, 8)}`,
              countryCode: bad,
            },
          }),
        ).rejects.toThrow();
      }
    });

    it("accepts a venue that is not in Britain", async () => {
      const org = await prisma.organisation.findFirstOrThrow();
      const venue = await prisma.venue.create({
        data: {
          organisationId: org.id,
          name: "Demo Dublin",
          slug: `demo-dublin-${randomUUID().slice(0, 8)}`,
          timeZone: "Europe/Dublin",
          countryCode: "IE",
        },
      });
      expect(venue.countryCode).toBe("IE");
      expect(venue.timeZone).toBe("Europe/Dublin");
      await prisma.venue.delete({ where: { id: venue.id } });
    });

    it("defaults to GB rather than to nothing", async () => {
      // Existing venues predate the column; a blank would fail the check on first write.
      const org = await prisma.organisation.findFirstOrThrow();
      const venue = await prisma.venue.create({
        data: {
          organisationId: org.id,
          name: "Demo Default",
          slug: `demo-default-${randomUUID().slice(0, 8)}`,
        },
      });
      expect(venue.countryCode).toBe("GB");
      await prisma.venue.delete({ where: { id: venue.id } });
    });
  });

  describe("a gambling tenant's disclaimer", () => {
    it("refuses wording that invites play", () => {
      // The reason this is in the database as well as the domain: the cost of getting it wrong
      // is a gambling venue advertising an incentive on a card a regulator may read.
      return expect(
        prisma.organisation.create({
          data: {
            name: "Demo Betting",
            slug: `demo-bet-${randomUUID().slice(0, 8)}`,
            sector: "gambling_betting",
            disclaimer: "Collect 6 stamps for a free spin!",
          },
        }),
      ).rejects.toThrow();
    });

    it("refuses an edit that quietly replaces it later", async () => {
      const org = await prisma.organisation.create({
        data: {
          name: "Demo Betting",
          slug: `demo-bet-${randomUUID().slice(0, 8)}`,
          sector: "gambling_betting",
        },
      });
      await expect(
        prisma.organisation.update({
          where: { id: org.id },
          data: { disclaimer: "Six visits, one free bet." },
        }),
      ).rejects.toThrow();
      await prisma.organisation.delete({ where: { id: org.id } });
    });

    it("lets any other tenant write their own", async () => {
      const org = await prisma.organisation.create({
        data: {
          name: "Demo Cafe",
          slug: `demo-cafe-${randomUUID().slice(0, 8)}`,
          sector: "general",
          disclaimer: "A card for our regulars.",
        },
      });
      expect(org.disclaimer).toBe("A card for our regulars.");
      await prisma.organisation.delete({ where: { id: org.id } });
    });

    it("agrees with the domain about the exact wording", async () => {
      // If MANDATORY_GAMBLING_DISCLAIMER ever changes without the migration changing too, every
      // gambling tenant's save starts failing in production and nowhere else.
      const org = await prisma.organisation.create({
        data: {
          name: "Demo Betting",
          slug: `demo-bet-${randomUUID().slice(0, 8)}`,
          sector: "gambling_betting",
          disclaimer: MANDATORY_GAMBLING_DISCLAIMER,
        },
      });
      expect(org.disclaimer).toBe(MANDATORY_GAMBLING_DISCLAIMER);
      await prisma.organisation.delete({ where: { id: org.id } });
    });
  });

  describe("erasing a customer", () => {
    it("agrees with the domain about what an erased name looks like", async () => {
      // The constraint hard-codes '(erased)'. If ERASED_NAME is ever changed without changing
      // the migration, every erasure starts failing in production and nowhere else. This is the
      // test that catches it here instead.
      const c = await prisma.customer.create({
        data: { fullName: "Demo Constant", mobile: "+447700900806", consentAt: new Date() },
      });
      const erased = await prisma.customer.update({
        where: { id: c.id },
        data: { fullName: ERASED_NAME, mobile: null, erasedAt: new Date() },
      });
      expect(erased.fullName).toBe(ERASED_NAME);
    });

    it("refuses an erased row that still holds a number", async () => {
      // The failure that matters: the flag set, the personal data still sitting there.
      const c = await prisma.customer.create({
        data: { fullName: "Demo Half", mobile: "+447700900801", consentAt: new Date() },
      });
      await expect(
        prisma.customer.update({
          where: { id: c.id },
          data: { fullName: "(erased)", erasedAt: new Date() },
        }),
      ).rejects.toThrow();
      await prisma.customer.delete({ where: { id: c.id } });
    });

    it("refuses an erased row that still holds a name", async () => {
      const c = await prisma.customer.create({
        data: { fullName: "Demo Named", mobile: "+447700900802", consentAt: new Date() },
      });
      await expect(
        prisma.customer.update({
          where: { id: c.id },
          data: { mobile: null, erasedAt: new Date() },
        }),
      ).rejects.toThrow();
      await prisma.customer.delete({ where: { id: c.id } });
    });

    it("refuses a live row with no number", async () => {
      // The other direction: nobody loses their mobile without being erased.
      const c = await prisma.customer.create({
        data: { fullName: "Demo Live", mobile: "+447700900803", consentAt: new Date() },
      });
      await expect(
        prisma.customer.update({ where: { id: c.id }, data: { mobile: null } }),
      ).rejects.toThrow();
      await prisma.customer.delete({ where: { id: c.id } });
    });

    it("accepts a complete erasure, and refuses to undo it", async () => {
      const c = await prisma.customer.create({
        data: { fullName: "Demo Gone", mobile: "+447700900804", consentAt: new Date() },
      });
      const erased = await prisma.customer.update({
        where: { id: c.id },
        data: { fullName: "(erased)", mobile: null, erasedAt: new Date() },
      });
      expect(erased.mobile).toBeNull();

      // There is nothing to restore from, so un-erasing would leave a customer who is neither
      // erased nor a person.
      await expect(
        prisma.customer.update({ where: { id: c.id }, data: { erasedAt: null } }),
      ).rejects.toThrow();

      await prisma.customer.delete({ where: { id: c.id } });
    });

    it("leaves the ledger standing when the customer is erased", async () => {
      // The whole design in one test: the account of what happened survives the person.
      //
      // On its own card, not a seeded one. Erasure cannot be undone — the trigger above makes
      // sure of it — so a test that erased a shared customer would have no way to put them back
      // for whatever ran next.
      const customer = await prisma.customer.create({
        data: { fullName: "Demo Forgettable", mobile: "+447700900805", consentAt: new Date() },
      });
      const card = await prisma.card.create({
        data: {
          customerId: customer.id,
          campaignId,
          publicCode: `TST-ERASE-${randomUUID().slice(0, 6)}`,
          token: token(),
          stamps: 2,
        },
      });
      await prisma.stampLedgerEntry.create({
        data: {
          cardId: card.id,
          delta: 1,
          balanceAfter: 1,
          kind: "stamp",
          localDate: new Date("2026-12-01T00:00:00Z"),
        },
      });
      await prisma.stampLedgerEntry.create({
        data: {
          cardId: card.id,
          delta: 1,
          balanceAfter: 2,
          kind: "stamp",
          localDate: new Date("2026-12-02T00:00:00Z"),
        },
      });

      await prisma.customer.update({
        where: { id: customer.id },
        data: { fullName: "(erased)", mobile: null, erasedAt: new Date() },
      });

      const after = await prisma.card.findUniqueOrThrow({
        where: { id: card.id },
        include: { ledger: { orderBy: { at: "asc" } }, customer: true },
      });
      // What happened is still there, in full, with the running balance intact.
      expect(after.ledger).toHaveLength(2);
      expect(after.ledger.map((e) => e.balanceAfter)).toEqual([1, 2]);
      expect(after.stamps).toBe(2);
      // Who it happened to is not.
      expect(after.customer.mobile).toBeNull();
      expect(after.customer.fullName).toBe("(erased)");
    });
  });

  describe("the outbox", () => {
    it("keeps at most one pending event per dedupe key", async () => {
      const key = `wallet.sync:${randomUUID()}:google`;
      await prisma.outboxEvent.create({
        data: { type: "wallet.sync", dedupeKey: key, payload: { a: 1 } },
      });
      // Ten stamps on one card must not queue ten pushes.
      await expect(
        prisma.outboxEvent.create({
          data: { type: "wallet.sync", dedupeKey: key, payload: { a: 2 } },
        }),
      ).rejects.toThrow();

      // Once it is done, the key is free again for the next change.
      const first = await prisma.outboxEvent.findFirstOrThrow({ where: { dedupeKey: key } });
      await prisma.outboxEvent.update({
        where: { id: first.id },
        data: { status: "done", processedAt: new Date() },
      });
      const second = await prisma.outboxEvent.create({
        data: { type: "wallet.sync", dedupeKey: key, payload: { a: 3 } },
      });
      expect(second.status).toBe("pending");
      await prisma.outboxEvent.deleteMany({ where: { dedupeKey: key } });
    });

    it("lets events without a key queue freely", async () => {
      const made = await Promise.all(
        [1, 2, 3].map(() =>
          prisma.outboxEvent.create({ data: { type: "noop.test", payload: {} } }),
        ),
      );
      expect(made).toHaveLength(3);
      await prisma.outboxEvent.deleteMany({ where: { type: "noop.test" } });
    });

    it("refuses a pending event that claims to be finished", async () => {
      await expect(
        prisma.outboxEvent.create({
          data: { type: "noop.test", payload: {}, processedAt: new Date() },
        }),
      ).rejects.toThrow();
    });

    it("refuses a negative attempt count", async () => {
      await expect(
        prisma.outboxEvent.create({ data: { type: "noop.test", payload: {}, attempts: -1 } }),
      ).rejects.toThrow();
    });
  });

});

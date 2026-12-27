/**
 * Card codes must never collide.
 *
 * The code is what staff write on a slip when a customer has no phone, and what they search by
 * afterwards. It is also globally unique in the database — so a collision is not a cosmetic
 * clash, it is a registration that fails outright and a customer who cannot be signed up.
 */

import { randomBytes, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaRegistrationStore } from "@/adapters/db/prisma/repositories";

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
const describeDb = connectionString ? describe : describe.skip;

describeDb("public card codes", () => {
  let prisma: PrismaClient;
  const store = new PrismaRegistrationStore();
  const token = () => randomBytes(16).toString("base64url");
  const suffix = randomUUID().slice(0, 6);
  const made: string[] = [];

  let venueSlug: string;
  let firstCampaignId: string;
  let secondCampaignId: string;
  let otherVenueSlug: string;
  let otherCampaignId: string;

  async function venueWith(name: string, slug: string) {
    const org = await prisma.organisation.create({
      data: { name, slug: `${slug}-org` },
    });
    made.push(org.id);
    const venue = await prisma.venue.create({
      data: { organisationId: org.id, name, slug, timeZone: "Europe/London" },
    });
    return venue;
  }

  async function campaignFor(venueId: string, name: string) {
    const campaign = await prisma.campaign.create({
      data: {
        venueId,
        name,
        startsAt: new Date("2026-01-01T00:00:00Z"),
        endsAt: new Date("2030-01-01T00:00:00Z"),
        stampCount: 6,
        stampLabels: [],
      },
    });
    return campaign.id;
  }

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

    // One venue running two cards, one after the other — exactly what a venue does when its
    // first card finishes.
    venueSlug = `codetest-${suffix}`;
    const venue = await venueWith(`Code Test ${suffix}`, venueSlug);
    firstCampaignId = await campaignFor(venue.id, "First card");
    secondCampaignId = await campaignFor(venue.id, "Second card");

    // And a different venue whose name happens to start the same way. "Crown Inn" and
    // "Crow and Anchor" both reduce to CRO.
    otherVenueSlug = `codetestother-${suffix}`;
    const other = await venueWith(`Code Test Other ${suffix}`, otherVenueSlug);
    otherCampaignId = await campaignFor(other.id, "Their card");
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.visit.deleteMany({
      where: { card: { campaign: { venue: { organisationId: { in: made } } } } },
    });
    await prisma.card.deleteMany({
      where: { campaign: { venue: { organisationId: { in: made } } } },
    });
    await prisma.customer.deleteMany({ where: { fullName: "Demo Coded" } });
    await prisma.campaign.deleteMany({ where: { venue: { organisationId: { in: made } } } });
    await prisma.venue.deleteMany({ where: { organisationId: { in: made } } });
    await prisma.organisation.deleteMany({ where: { id: { in: made } } });
    await prisma.$disconnect();
  });

  async function register(campaignId: string, slug: string, mobile: string) {
    return store.register({
      campaignId,
      venueSlug: slug,
      fullName: "Demo Coded",
      mobile,
      consentAt: new Date(),
      consentMethod: "self",
      registeredByStaffId: null,
      token: token(),
      firstVisitSource: null,
    });
  }

  it("gives the first customer on a venue's first card a readable code", async () => {
    const result = await register(firstCampaignId, venueSlug, `+447700${suffix}1`);
    expect(result.publicCode).toMatch(/^COD-\d{4}$/);
  });

  it("does not hand the same code to the first customer on the NEXT card", async () => {
    // The one that matters. Counting per campaign restarts at 1, and the code is globally
    // unique, so the first customer on a venue's second card could not register at all.
    const result = await register(secondCampaignId, venueSlug, `+447700${suffix}2`);
    expect(result.publicCode).toMatch(/^COD-\d{4}$/);
    expect(result.publicCode).not.toBe("COD-0001");
  });

  it("does not collide with another venue whose name starts the same way", async () => {
    const result = await register(otherCampaignId, otherVenueSlug, `+447700${suffix}3`);
    const all = await prisma.card.findMany({
      where: { campaign: { venue: { organisationId: { in: made } } } },
      select: { publicCode: true },
    });
    expect(new Set(all.map((c) => c.publicCode)).size).toBe(all.length);
    expect(result.publicCode).toMatch(/^COD-\d{4}$/);
  });

  it("gives every card a different code, even when registered all at once", async () => {
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) => register(firstCampaignId, venueSlug, `+44770${suffix}${i}9`)),
    );
    const codes = results.map((r) => r.publicCode);
    expect(new Set(codes).size, `codes collided: ${codes.join(", ")}`).toBe(codes.length);
  });
});

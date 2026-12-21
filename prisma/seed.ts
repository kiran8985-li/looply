/**
 * Demo data for local testing. Names are clearly fictional (CLAUDE.md section 11).
 * Safe to run repeatedly: everything is upserted by a stable key.
 */

import { existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("Set DATABASE_URL in .env.local before seeding.");
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

const FESTIVE_LABELS = [
  "£5 Cash Match",
  "Stamp only",
  "£5 Cash Match",
  "Stamp only",
  "£10 Cash Match",
  "£20 Cash Match",
];

async function main() {
  // Two tenants on purpose. A single-tenant seed would let a missing scope pass every test,
  // which is exactly the bug rule 8 exists to catch.
  const merkur = await prisma.organisation.upsert({
    where: { slug: "merkur" },
    update: { name: "MERKUR Slots" },
    create: { name: "MERKUR Slots", slug: "merkur" },
  });
  const demoOrg = await prisma.organisation.upsert({
    where: { slug: "demo-co" },
    update: { name: "Demo Leisure" },
    create: {
      name: "Demo Leisure",
      slug: "demo-co",
      // A different tenant, with its own wording and colours.
      disclaimer: "Visit record only. Not a redeemable ticket.",
      brandInk: "#1c2a4a",
      brandAccent: "#f5b000",
    },
  });

  const venue = await prisma.venue.upsert({
    where: { slug: "welling" },
    update: { name: "Welling", organisationId: merkur.id },
    create: {
      organisationId: merkur.id,
      name: "Welling",
      slug: "welling",
      // Welling high street, to the nearest street. Used for pass relevance only.
      latitude: 51.4595,
      longitude: 0.1057,
    },
  });

  const existingCampaign = await prisma.campaign.findFirst({
    where: { venueId: venue.id, name: "Festive" },
  });
  const campaign = existingCampaign
    ? await prisma.campaign.update({
        where: { id: existingCampaign.id },
        data: { stampCount: 6, stampLabels: FESTIVE_LABELS },
      })
    : await prisma.campaign.create({
        data: {
          venueId: venue.id,
          name: "Festive",
          startsAt: new Date("2026-12-26T00:00:00Z"),
          endsAt: new Date("2027-01-03T23:59:59Z"),
          stampCount: 6,
          stampLabels: FESTIVE_LABELS,
        },
      });

  await prisma.staff.upsert({
    where: { authUserId: "demo-manager" },
    update: { name: "Demo Morgan", email: "demo.morgan@example.invalid", role: "manager", organisationId: merkur.id, venueId: venue.id },
    create: {
      authUserId: "demo-manager",
      name: "Demo Morgan",
      email: "demo.morgan@example.invalid",
      role: "manager",
      organisationId: merkur.id,
      venueId: venue.id,
    },
  });
  await prisma.staff.upsert({
    where: { authUserId: "demo-staff" },
    update: { name: "Demo Sam", email: "demo.sam@example.invalid", role: "staff", organisationId: merkur.id, venueId: venue.id },
    create: {
      authUserId: "demo-staff",
      name: "Demo Sam",
      email: "demo.sam@example.invalid",
      role: "staff",
      organisationId: merkur.id,
      venueId: venue.id,
    },
  });

  // A second venue whose campaign is running right now, so the whole journey can be walked
  // through before 26 December. /join/welling honestly shows "not open yet" until then.
  const demoVenue = await prisma.venue.upsert({
    where: { slug: "demo" },
    update: { name: "Demo (testing)", organisationId: demoOrg.id },
    create: {
      organisationId: demoOrg.id,
      name: "Demo (testing)",
      slug: "demo",
      latitude: 51.4595,
      longitude: 0.1057,
    },
  });
  const demoCampaign = await prisma.campaign.findFirst({
    where: { venueId: demoVenue.id, name: "Festive (demo)" },
  });
  const now = new Date();
  const dayMs = 24 * 60 * 60 * 1000;
  if (demoCampaign) {
    await prisma.campaign.update({
      where: { id: demoCampaign.id },
      data: {
        startsAt: new Date(now.getTime() - dayMs),
        endsAt: new Date(now.getTime() + 60 * dayMs),
        stampCount: 6,
        stampLabels: FESTIVE_LABELS,
      },
    });
  } else {
    await prisma.campaign.create({
      data: {
        venueId: demoVenue.id,
        name: "Festive (demo)",
        startsAt: new Date(now.getTime() - dayMs),
        endsAt: new Date(now.getTime() + 60 * dayMs),
        stampCount: 6,
        stampLabels: FESTIVE_LABELS,
      },
    });
  }
  await prisma.staff.upsert({
    where: { authUserId: "demo-manager-demo-venue" },
    update: { name: "Demo Pat", email: "demo.pat@example.invalid", role: "manager", organisationId: demoOrg.id, venueId: demoVenue.id },
    create: {
      authUserId: "demo-manager-demo-venue",
      name: "Demo Pat",
      email: "demo.pat@example.invalid",
      role: "manager",
      organisationId: demoOrg.id,
      venueId: demoVenue.id,
    },
  });
  await prisma.staff.upsert({
    where: { authUserId: "demo-staff-demo-venue" },
    update: { name: "Demo Robin", email: "demo.robin@example.invalid", role: "staff", organisationId: demoOrg.id, venueId: demoVenue.id },
    create: {
      authUserId: "demo-staff-demo-venue",
      name: "Demo Robin",
      email: "demo.robin@example.invalid",
      role: "staff",
      organisationId: demoOrg.id,
      venueId: demoVenue.id,
    },
  });

  const demoCustomers = [
    { fullName: "Demo Alex", mobile: "+447700900001", code: "WEL-0001" },
    { fullName: "Demo Jordan", mobile: "+447700900002", code: "WEL-0002" },
  ];

  for (const demo of demoCustomers) {
    const existing = await prisma.card.findUnique({
      where: { publicCode: demo.code },
      include: { customer: true },
    });
    if (existing) continue;

    const customer = await prisma.customer.create({
      data: { fullName: demo.fullName, mobile: demo.mobile, consentAt: new Date() },
    });
    await prisma.card.create({
      data: {
        customerId: customer.id,
        campaignId: campaign.id,
        publicCode: demo.code,
        token: randomBytes(16).toString("base64url"),
        visits: { create: { source: "registration" } },
      },
    });
  }

  const cards = await prisma.card.findMany({
    where: { campaignId: campaign.id },
    select: { publicCode: true, token: true, stamps: true },
    orderBy: { publicCode: "asc" },
  });

  console.log(`Seeded organisations "${merkur.name}" and "${demoOrg.name}" — two tenants.`);
  console.log(`Seeded venue "${venue.name}" and campaign "${campaign.name}" (26 Dec - 3 Jan).`);
  console.log('Seeded venue "Demo (testing)" with a campaign running now: open /join/demo.');
  console.log("Staff: Demo Morgan (manager), Demo Sam (staff).");
  console.log("Demo cards — open these to see the web card:");
  for (const card of cards) {
    console.log(`  ${card.publicCode}  ${card.stamps} stamps  →  /card/${card.token}`);
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });

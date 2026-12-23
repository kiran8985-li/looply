/**
 * Clears the testing venue's customers, cards and visits, so the dashboard is readable again
 * after a run of the end-to-end tests. It only ever touches the venue with slug `demo`; the
 * real Welling data is never in scope.
 */

import { existsSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!connectionString) throw new Error("Set DATABASE_URL in .env.local first.");

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

async function main() {
  const venues = await prisma.venue.findMany({
    where: { slug: { in: ["demo", "demo-rewards"] } },
    select: { id: true },
  });
  if (venues.length === 0) {
    console.log("No demo venue; nothing to clear.");
    return;
  }

  const venueIds = venues.map((v) => v.id);
  const cards = await prisma.card.findMany({
    where: { campaign: { venueId: { in: venueIds } } },
    select: { id: true, customerId: true },
  });
  const cardIds = cards.map((c) => c.id);
  const customerIds = [...new Set(cards.map((c) => c.customerId))];

  await prisma.stampLedgerEntry.deleteMany({ where: { cardId: { in: cardIds } } });
  await prisma.redemption.deleteMany({ where: { cardId: { in: cardIds } } });
  await prisma.visit.deleteMany({ where: { cardId: { in: cardIds } } });
  await prisma.card.deleteMany({ where: { id: { in: cardIds } } });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });

  console.log(`Cleared ${cardIds.length} demo card(s), their visits and rewards. Welling is untouched.`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });

/**
 * Dependency wiring. The one place that knows which concrete adapter is in use, so swapping
 * Prisma, Supabase or a Wallet library touches this file and that adapter's folder only.
 */

import {
  PrismaAuditLogRepository,
  PrismaCampaignRepository,
  PrismaCardRepository,
  PrismaRegistrationStore,
  PrismaVisitRepository,
} from "@/adapters/db/prisma/repositories";
import { systemClock, type Clock } from "@/ports/clock";
import { DisabledWalletProvider, type WalletProvider } from "@/ports/wallet";
import { newCardToken } from "@/lib/tokens";
import type {
  AuditLogRepository,
  CampaignRepository,
  CardRepository,
  RegistrationStore,
  VisitRepository,
} from "@/ports/repositories";

export type Container = {
  campaigns: CampaignRepository;
  cards: CardRepository;
  visits: VisitRepository;
  registrations: RegistrationStore;
  auditLog: AuditLogRepository;
  wallets: WalletProvider[];
  clock: Clock;
  newToken: () => string;
};

let container: Container | null = null;

export function getContainer(): Container {
  if (container) return container;
  container = {
    campaigns: new PrismaCampaignRepository(),
    cards: new PrismaCardRepository(),
    visits: new PrismaVisitRepository(),
    registrations: new PrismaRegistrationStore(),
    auditLog: new PrismaAuditLogRepository(),
    // Day 3 and Day 4 replace these with the real providers. Until a Wallet's variables are
    // present it stays switched off and the web card carries the stamps on its own.
    wallets: [new DisabledWalletProvider("apple"), new DisabledWalletProvider("google")],
    clock: systemClock,
    newToken: newCardToken,
  };
  return container;
}

/** Tests replace parts of the container. */
export function setContainer(next: Container | null): void {
  container = next;
}

/**
 * Dependency wiring. The one place that knows which concrete adapter is in use, so swapping
 * Prisma, Supabase or a Wallet library touches this file and that adapter's folder only.
 */

import {
  PrismaAuditLogRepository,
  PrismaCampaignRepository,
  PrismaDashboardRepository,
  PrismaCardRepository,
  PrismaRegistrationStore,
  PrismaWalletSyncQueue,
  PrismaVisitRepository,
} from "@/adapters/db/prisma/repositories";
import { systemClock, type Clock } from "@/ports/clock";
import { GoogleWalletProvider } from "@/adapters/wallet/google/google-wallet-provider";
import { DisabledWalletProvider, type WalletProvider, type WalletSyncQueue } from "@/ports/wallet";
import { isGoogleWalletEnabled } from "./features";
import { newCardToken } from "@/lib/tokens";
import { DevStaffAuth } from "@/adapters/auth/dev/dev-staff-auth";
import { SupabaseStaffAuth } from "@/adapters/auth/supabase/supabase-staff-auth";
import { UnavailableStaffAuth } from "@/adapters/auth/unavailable-staff-auth";
import { isSupabaseAuthConfigured } from "./features";
import type { StaffAuth } from "@/ports/auth";
import type {
  AuditLogRepository,
  DashboardRepository,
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
  dashboard: DashboardRepository;
  auth: StaffAuth;
  wallets: WalletProvider[];
  walletSync: WalletSyncQueue;
  clock: Clock;
  newToken: () => string;
};

/**
 * Supabase Auth as soon as its keys exist. Without them, the development sign-in — but only
 * outside production, so a live deployment with missing keys shuts the dashboard rather than
 * opening it to anyone.
 */
function chooseStaffAuth(): StaffAuth {
  if (isSupabaseAuthConfigured()) return new SupabaseStaffAuth();
  if (process.env.NODE_ENV === "production") return new UnavailableStaffAuth();
  return new DevStaffAuth();
}

let container: Container | null = null;

export function getContainer(): Container {
  if (container) return container;
  container = {
    campaigns: new PrismaCampaignRepository(),
    cards: new PrismaCardRepository(),
    visits: new PrismaVisitRepository(),
    registrations: new PrismaRegistrationStore(),
    auditLog: new PrismaAuditLogRepository(),
    dashboard: new PrismaDashboardRepository(),
    auth: chooseStaffAuth(),
    // Day 4 replaces the Apple placeholder. Until a Wallet's variables are present it stays
    // switched off and the web card carries the stamps on its own.
    wallets: [
      new DisabledWalletProvider("apple"),
      isGoogleWalletEnabled() ? new GoogleWalletProvider() : new DisabledWalletProvider("google"),
    ],
    walletSync: new PrismaWalletSyncQueue(),
    clock: systemClock,
    newToken: newCardToken,
  };
  return container;
}

/** Tests replace parts of the container. */
export function setContainer(next: Container | null): void {
  container = next;
}

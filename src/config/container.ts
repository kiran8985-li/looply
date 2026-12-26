/**
 * Dependency wiring. The one place that knows which concrete adapter is in use, so swapping
 * Prisma, Supabase or a Wallet library touches this file and that adapter's folder only.
 */

import {
  PrismaAuditLogRepository,
  PrismaCampaignRepository,
  PrismaDashboardRepository,
  PrismaCardRepository,
  PrismaLedgerRepository,
  PrismaRedemptionRepository,
  PrismaRegistrationStore,
  PrismaHealthRepository,
  PrismaStaffRepository,
  PrismaTenantStore,
  PrismaOutboxRepository,
  PrismaVisitRepository,
} from "@/adapters/db/prisma/repositories";
import { systemClock, type Clock } from "@/ports/clock";
import { GoogleWalletProvider } from "@/adapters/wallet/google/google-wallet-provider";
import { DisabledWalletProvider, type WalletProvider } from "@/ports/wallet";
import { isGoogleWalletEnabled } from "./features";
import { newCardToken } from "@/lib/tokens";
import { DevStaffAuth } from "@/adapters/auth/dev/dev-staff-auth";
import { SupabaseStaffAuth } from "@/adapters/auth/supabase/supabase-staff-auth";
import { MemoryRateLimiter } from "@/adapters/rate-limit/memory-rate-limiter";
import { PrismaRateLimiter } from "@/adapters/rate-limit/prisma-rate-limiter";
import { SupabaseStaffAccounts } from "@/adapters/auth/supabase/supabase-staff-accounts";
import { UnavailableStaffAccounts } from "@/adapters/auth/unavailable-staff-accounts";
import { UnavailableStaffAuth } from "@/adapters/auth/unavailable-staff-auth";
import {
  isDatabaseConfigured,
  isDemoMode,
  isPasswordSignInConfigured,
  isSupabaseAuthConfigured,
} from "./features";
import type { StaffAuth } from "@/ports/auth";
import type { RateLimiter } from "@/ports/rate-limiter";
import type { StaffAccounts } from "@/ports/staff-accounts";
import type {
  AuditLogRepository,
  DashboardRepository,
  CampaignRepository,
  CardRepository,
  RegistrationStore,
  HealthRepository,
  LedgerRepository,
  OutboxRepository,
  RedemptionRepository,
  StaffRepository,
  TenantStore,
  VisitRepository,
} from "@/ports/repositories";

export type Container = {
  campaigns: CampaignRepository;
  cards: CardRepository;
  visits: VisitRepository;
  registrations: RegistrationStore;
  tenants: TenantStore;
  staff: StaffRepository;
  redemptions: RedemptionRepository;
  ledger: LedgerRepository;
  health: HealthRepository;
  auditLog: AuditLogRepository;
  dashboard: DashboardRepository;
  auth: StaffAuth;
  accounts: StaffAccounts;
  wallets: WalletProvider[];
  outbox: OutboxRepository;
  rateLimiter: RateLimiter;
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
  // A deployment marked DEMO_MODE is meant to be signed into without a password. Any other
  // production deployment without Supabase keys stays shut.
  if (process.env.NODE_ENV === "production" && !isDemoMode()) return new UnavailableStaffAuth();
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
    tenants: new PrismaTenantStore(),
    staff: new PrismaStaffRepository(),
    redemptions: new PrismaRedemptionRepository(),
    ledger: new PrismaLedgerRepository(),
    health: new PrismaHealthRepository(),
    auditLog: new PrismaAuditLogRepository(),
    dashboard: new PrismaDashboardRepository(),
    auth: chooseStaffAuth(),
    accounts: isPasswordSignInConfigured()
      ? new SupabaseStaffAccounts()
      : new UnavailableStaffAccounts(),
    // Apple Wallet is deferred (owner, 20 Dec 2026), so only Google is wired up. Until its
    // variables are present it stays switched off and the web card carries the stamps alone.
    wallets: [
      isGoogleWalletEnabled() ? new GoogleWalletProvider() : new DisabledWalletProvider("google"),
    ],
    outbox: new PrismaOutboxRepository(),
    // Shared counting wherever there is a database to share. The in-memory one counts per
    // process, which on a serverless host means it barely counts at all.
    rateLimiter: isDatabaseConfigured() ? new PrismaRateLimiter() : new MemoryRateLimiter(),
    clock: systemClock,
    newToken: newCardToken,
  };
  return container;
}

/** Tests replace parts of the container. */
export function setContainer(next: Container | null): void {
  container = next;
}

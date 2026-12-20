/**
 * Feature flags. A Wallet switches itself on only when all of its variables are present
 * (CLAUDE.md section 3). With neither Wallet configured the web card still works, and that is
 * exactly how development runs until the owner adds the keys.
 */

import { env } from "./env";

export function isAppleWalletEnabled(): boolean {
  const e = env();
  return Boolean(
    e.APPLE_PASS_TYPE_ID &&
      e.APPLE_TEAM_ID &&
      e.APPLE_PASS_CERT_PEM &&
      e.APPLE_PASS_KEY_PEM &&
      e.APPLE_WWDR_CERT_PEM,
  );
}

export function isGoogleWalletEnabled(): boolean {
  const e = env();
  return Boolean(e.GOOGLE_WALLET_ISSUER_ID && e.GOOGLE_SERVICE_ACCOUNT_JSON);
}

export function isSupabaseAuthConfigured(): boolean {
  const e = env();
  return Boolean(e.NEXT_PUBLIC_SUPABASE_URL && e.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export function isDatabaseConfigured(): boolean {
  return Boolean(env().DATABASE_URL);
}

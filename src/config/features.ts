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

/**
 * Can people sign in with a password, and can accounts be made for them?
 *
 * Needs the service role key as well as the two public ones: without it an account can be
 * checked but never created, so a venue could sign up and then have nobody able to get in.
 */
export function isPasswordSignInConfigured(): boolean {
  const e = env();
  return Boolean(
    e.NEXT_PUBLIC_SUPABASE_URL && e.NEXT_PUBLIC_SUPABASE_ANON_KEY && e.SUPABASE_SERVICE_ROLE_KEY,
  );
}

/**
 * A public demo deployment: passwordless sign-up and sign-in, clearly marked. Supabase Auth
 * always wins where it is configured, so turning this on cannot weaken a real deployment.
 */
export function isDemoMode(): boolean {
  return env().DEMO_MODE === true && !isSupabaseAuthConfigured();
}

/** Can a visitor create a tenant for themselves right now? */
export function isSelfServeSignUpOpen(): boolean {
  return isDemoMode() || process.env.NODE_ENV !== "production";
}

export function isDatabaseConfigured(): boolean {
  return Boolean(env().DATABASE_URL);
}

/**
 * Supabase Auth: the agreed way staff sign in (CLAUDE.md section 3).
 *
 * Supabase holds the email and password; our `staff` table holds the name, role and venue, keyed
 * by `auth_user_id`. A Supabase user with no `staff` row is refused — being able to sign in to
 * Supabase is not the same as being staff at a venue.
 *
 * This runs as soon as the owner adds NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.
 * It is tested against a mocked client, because the keys are the owner's.
 */

import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/config/env";
import type { SignInResult, StaffAuth, StaffMember } from "@/ports/auth";
import { staffByAuthUserId } from "../staff-lookup";

export type StaffByAuthUserId = (authUserId: string) => Promise<StaffMember | null>;

export class SupabaseStaffAuth implements StaffAuth {
  readonly kind = "supabase" as const;

  constructor(
    private readonly makeClient: () => Promise<SupabaseClient> = defaultClient,
    private readonly lookup: StaffByAuthUserId = staffByAuthUserId,
  ) {}

  async currentStaff(): Promise<StaffMember | null> {
    const client = await this.makeClient();
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) return null;
    return this.lookup(data.user.id);
  }

  async signIn(credentials: { email: string; password: string }): Promise<SignInResult> {
    const client = await this.makeClient();
    const { data, error } = await client.auth.signInWithPassword({
      email: credentials.email,
      password: credentials.password,
    });
    if (error || !data.user) {
      // Deliberately vague: never say whether the email exists.
      return { ok: false, message: "That email and password did not match." };
    }
    const staff = await this.lookup(data.user.id);
    if (!staff) {
      await client.auth.signOut();
      return { ok: false, message: "This account is not set up as staff. Ask your manager." };
    }
    return { ok: true, staff };
  }

  async signOut(): Promise<void> {
    const client = await this.makeClient();
    await client.auth.signOut();
  }
}

async function defaultClient(): Promise<SupabaseClient> {
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY } = env();
  if (!NEXT_PUBLIC_SUPABASE_URL || !NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new Error("Supabase Auth is not configured.");
  }
  const jar = await cookies();
  return createServerClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (toSet: { name: string; value: string; options: CookieOptions }[]) => {
        try {
          for (const { name, value, options } of toSet) jar.set(name, value, options);
        } catch {
          // Called from a Server Component, where cookies cannot be written. The session is
          // refreshed by the route handlers instead.
        }
      },
    },
  });
}

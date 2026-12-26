/**
 * Staff accounts in Supabase Auth.
 *
 * Two different clients, for two different reasons:
 *
 *   - the ADMIN client, holding the service role key, makes and removes accounts. That key
 *     bypasses every row-level policy in the project, so it is created per call, never cached
 *     on a module, never sent to the browser, and never used for anything a request can steer.
 *   - the REQUEST client, holding the anon key and the caller's cookies, is what sets the
 *     password of whoever is signed in right now. Using the admin client for that would mean
 *     trusting a user id the request supplied; this way Supabase decides whose password it is.
 *
 * Tested against a mocked client, because the keys are the owner's (CLAUDE.md section 2).
 */

import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/config/env";
import type { AccountOutcome, SetupLinkOutcome, StaffAccounts } from "@/ports/staff-accounts";

export type AdminClientFactory = () => SupabaseClient;
export type RequestClientFactory = () => Promise<SupabaseClient>;

export class SupabaseStaffAccounts implements StaffAccounts {
  readonly kind = "supabase" as const;

  constructor(
    private readonly admin: AdminClientFactory = defaultAdminClient,
    private readonly forRequest: RequestClientFactory = defaultRequestClient,
    private readonly enabled: () => boolean = defaultEnabled,
  ) {}

  isEnabled(): boolean {
    return this.enabled();
  }

  async create(input: { email: string; password: string }): Promise<AccountOutcome> {
    if (!this.isEnabled()) return { ok: false, message: "Password sign-in is not switched on." };
    try {
      const { data, error } = await this.admin().auth.admin.createUser({
        email: input.email,
        password: input.password,
        // They are sitting at the form having just typed the address. Requiring them to go and
        // click a link before they can use the dashboard they just made helps nobody.
        email_confirm: true,
      });
      if (error || !data.user) return { ok: false, message: readable(error?.message) };
      return { ok: true, authUserId: data.user.id };
    } catch (error) {
      return { ok: false, message: readable(asMessage(error)) };
    }
  }

  async createSetupLink(input: {
    email: string;
    type: "invite" | "recovery";
    redirectTo: string;
  }): Promise<SetupLinkOutcome> {
    if (!this.isEnabled()) return { ok: false, message: "Password sign-in is not switched on." };
    try {
      // generateLink makes the account (for an invite) and hands the link back instead of
      // posting it. Supabase's own mail would refuse a real staff address anyway, and the
      // person is at the counter, so the link goes on the screen.
      const { data, error } = await this.admin().auth.admin.generateLink({
        type: input.type,
        email: input.email,
        options: { redirectTo: input.redirectTo },
      });
      const link = data?.properties?.action_link;
      const userId = data?.user?.id;
      if (error || !link || !userId) return { ok: false, message: readable(error?.message) };
      return { ok: true, authUserId: userId, link };
    } catch (error) {
      return { ok: false, message: readable(asMessage(error)) };
    }
  }

  async sendPasswordReset(input: { email: string; redirectTo: string }): Promise<void> {
    if (!this.isEnabled()) return;
    try {
      const client = await this.forRequest();
      await client.auth.resetPasswordForEmail(input.email, { redirectTo: input.redirectTo });
    } catch {
      // Swallowed on purpose. The caller shows the same message whatever happened, so that a
      // failure here cannot become a way to find out which addresses have accounts.
    }
  }

  async setOwnPassword(password: string): Promise<{ ok: true } | { ok: false; message: string }> {
    if (!this.isEnabled()) return { ok: false, message: "Password sign-in is not switched on." };
    try {
      const client = await this.forRequest();
      // Supabase takes the user from the session on this request. Nothing the caller sent says
      // whose password this is, which is the whole point of not using the admin client here.
      const { error } = await client.auth.updateUser({ password });
      if (error) return { ok: false, message: readable(error.message) };
      return { ok: true };
    } catch (error) {
      return { ok: false, message: readable(asMessage(error)) };
    }
  }

  async remove(authUserId: string): Promise<void> {
    if (!this.isEnabled()) return;
    try {
      await this.admin().auth.admin.deleteUser(authUserId);
    } catch {
      // Their staff row has already gone, so they can no longer reach anything. Leaving an
      // orphaned Supabase user is untidy, not dangerous, and must not fail the removal.
    }
  }
}

/**
 * Supabase's own wording, where it is safe, and ours where it is not.
 *
 * Its messages are written for developers and some of them say more than an unauthenticated
 * visitor should hear, so anything unrecognised becomes a flat sentence.
 */
function readable(message: string | undefined): string {
  const text = (message ?? "").toLowerCase();
  if (text.includes("already been registered") || text.includes("already exists")) {
    return "There is already an account with that email.";
  }
  if (text.includes("password") && text.includes("should be at least")) {
    return "That password is too short.";
  }
  if (text.includes("rate limit") || text.includes("too many")) {
    return "Too many attempts just now. Please try again in a few minutes.";
  }
  if (text.includes("invalid") && text.includes("email")) {
    return "That does not look like an email address.";
  }
  if (text.includes("not authorized") || text.includes("not_authorized")) {
    // Supabase's built-in mail only reaches the project's own team. Said in terms of what to
    // do about it, because "Email address not authorized" tells a manager nothing.
    return "Supabase will not email that address yet. Hand over the setup link instead, or add an SMTP provider.";
  }
  return "That could not be done just now. Please try again.";
}

function asMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function defaultEnabled(): boolean {
  const e = env();
  return Boolean(
    e.NEXT_PUBLIC_SUPABASE_URL && e.NEXT_PUBLIC_SUPABASE_ANON_KEY && e.SUPABASE_SERVICE_ROLE_KEY,
  );
}

function defaultAdminClient(): SupabaseClient {
  const { NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = env();
  if (!NEXT_PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Supabase admin access is not configured.");
  }
  return createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    // No session is kept for the admin client: it acts for the platform, never for a person.
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function defaultRequestClient(): Promise<SupabaseClient> {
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
          // A Server Component cannot write cookies; the route handlers refresh the session.
        }
      },
    },
  });
}

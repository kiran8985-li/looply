/**
 * Development sign-in.
 *
 * Supabase Auth is the agreed way in (see the supabase adapter). This stands in while its keys
 * are absent, so the dashboard can be built and reviewed on a free local setup.
 *
 * It is deliberately NOT a password system: it lists the seeded staff and lets you pick one.
 * The container refuses to build it in production (see src/config/container.ts), so it cannot
 * be mistaken for a way in at the venue — without Supabase keys, production has no sign-in at
 * all and the dashboard stays shut.
 */

import { cookies } from "next/headers";
import type { SignInResult, StaffAuth, StaffMember } from "@/ports/auth";
import {
  SESSION_COOKIE,
  createSession,
  destroySession,
  pruneExpiredSessions,
  staffIdForSession,
} from "../session-store";
import { staffByEmail, staffById } from "../staff-lookup";

export class DevStaffAuth implements StaffAuth {
  readonly kind = "development" as const;

  async currentStaff(): Promise<StaffMember | null> {
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    if (!token) return null;
    const staffId = await staffIdForSession(token);
    return staffId ? staffById(staffId) : null;
  }

  /**
   * Signs in by email alone — this stand-in has no passwords.
   *
   * It deliberately does NOT list the staff it knows about. An earlier version offered a list
   * to pick from, which showed every tenant's staff names to any visitor: a tenant leak on the
   * one page that has no tenant yet.
   */
  async signIn(credentials: { email: string }): Promise<SignInResult> {
    const staff = await staffByEmail(credentials.email);
    // Deliberately vague: never say whether an account exists.
    if (!staff) return { ok: false, message: "No account matches that email." };
    await this.startSession(staff.id);
    return { ok: true, staff };
  }

  /** Used straight after sign-up, when the account has just been created in the same request. */
  async signInAs(staffId: string): Promise<SignInResult> {
    const staff = await staffById(staffId);
    if (!staff) return { ok: false, message: "That staff member no longer exists." };
    await this.startSession(staff.id);
    return { ok: true, staff };
  }

  private async startSession(staffId: string): Promise<void> {
    await pruneExpiredSessions();
    const { token, expiresAt } = await createSession(staffId);
    (await cookies()).set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: expiresAt,
    });
  }

  async signOut(): Promise<void> {
    const jar = await cookies();
    const token = jar.get(SESSION_COOKIE)?.value;
    if (token) await destroySession(token);
    jar.delete(SESSION_COOKIE);
  }
}

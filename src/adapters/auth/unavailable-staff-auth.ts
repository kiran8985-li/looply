/**
 * No sign-in at all: production with no Supabase keys. The dashboard stays shut rather than
 * falling back to the development sign-in.
 */

import type { SignInResult, StaffAuth, StaffMember } from "@/ports/auth";

export class UnavailableStaffAuth implements StaffAuth {
  readonly kind = "unavailable" as const;

  async currentStaff(): Promise<StaffMember | null> {
    return null;
  }

  async signIn(): Promise<SignInResult> {
    return {
      ok: false,
      message:
        "Staff sign-in is not switched on. Set DEMO_MODE=true for a demo deployment, or add the " +
        "Supabase keys for real accounts, then redeploy.",
    };
  }

  async signOut(): Promise<void> {
    // Nothing to sign out of.
  }
}

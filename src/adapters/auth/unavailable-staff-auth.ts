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
      message: "Staff sign-in is not configured yet. Add the Supabase keys to switch it on.",
    };
  }

  async signOut(): Promise<void> {
    // Nothing to sign out of.
  }
}

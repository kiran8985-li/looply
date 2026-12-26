/**
 * No identity provider configured.
 *
 * Every method refuses rather than pretending. A deployment in this state runs the demo
 * sign-in, which makes its own ids; nothing here is ever called from that path.
 */

import type { AccountOutcome, SetupLinkOutcome, StaffAccounts } from "@/ports/staff-accounts";

const OFF = "Password sign-in is not switched on for this deployment.";

export class UnavailableStaffAccounts implements StaffAccounts {
  readonly kind = "unavailable" as const;

  isEnabled(): boolean {
    return false;
  }
  async create(): Promise<AccountOutcome> {
    return { ok: false, message: OFF };
  }
  async createSetupLink(): Promise<SetupLinkOutcome> {
    return { ok: false, message: OFF };
  }
  async sendPasswordReset(): Promise<void> {
    // Says nothing, does nothing: the screen's answer must not depend on the provider either.
  }
  async setOwnPassword(): Promise<{ ok: false; message: string }> {
    return { ok: false, message: OFF };
  }
  async remove(): Promise<void> {
    // Nothing to remove.
  }
}

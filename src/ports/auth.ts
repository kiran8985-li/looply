/**
 * Staff authentication port.
 *
 * Two implementations sit behind it: Supabase Auth (the agreed stack, used as soon as its keys
 * are present) and a development sign-in used while they are not. Everything above this file
 * only ever sees a `StaffMember`.
 */

import type { StaffRole } from "@/domain/types";

export type StaffMember = {
  id: string;
  authUserId: string;
  name: string;
  email: string | null;
  role: StaffRole;
  /** The tenant this person works for. Every request they make is scoped to it. */
  organisationId: string;
  organisationName: string;
  /** The tenant's own colours, for the dashboard they are about to see. */
  organisationBrand: { ink: string; accent: string };
  /** Their logo, where they have given one. */
  organisationLogoUri: string | null;
  venueId: string;
  venueSlug: string;
  venueName: string;
  /** Their venue's IANA zone: what "today" means on their dashboard. */
  venueTimeZone: string;
};

export type SignInResult =
  | { ok: true; staff: StaffMember }
  | { ok: false; message: string };

export interface StaffAuth {
  /** How this implementation signs people in, so the login page can render the right form. */
  readonly kind: "supabase" | "development" | "unavailable";
  /** The signed-in staff member for the current request, or null. */
  currentStaff(): Promise<StaffMember | null>;
  signIn(credentials: { email: string; password: string }): Promise<SignInResult>;
  /** Development sign-in: pick a seeded staff member, no password. Never in production. */
  signInAs?(staffId: string): Promise<SignInResult>;
  signOut(): Promise<void>;
}

/** Rule: manager-only actions check the role on the server, not just in the UI. */
export function isManager(staff: StaffMember | null): boolean {
  return staff?.role === "manager";
}

/** The tenant a signed-in staff member acts for. The only way a scope is ever made. */
export function scopeOf(staff: StaffMember): { organisationId: string } {
  return { organisationId: staff.organisationId };
}

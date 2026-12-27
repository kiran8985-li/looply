/**
 * Registration rules.
 *
 * Owner decision (20 Dec 2026): registration counts as visit 1. The customer does not have to
 * tap the check-in tag again on the day they sign up.
 *
 * It still goes through staff approval, because rule 1 is unconditional: a fixed NFC address can
 * be copied, so nothing adds a stamp without a staff decision. Registration therefore creates a
 * *pending* visit with source `registration`, which appears on the Today screen like any other.
 */

import type { VisitSource } from "./types";

export const REGISTRATION_COUNTS_AS_VISIT_1 = true;

export type RegistrationVisitPlan = { source: VisitSource } | null;

/** The visit to create alongside a new card, or null if registration is not a visit. */
export function registrationVisitPlan(): RegistrationVisitPlan {
  return REGISTRATION_COUNTS_AS_VISIT_1 ? { source: "registration" } : null;
}

/** Card codes look like `WEL-0001`: venue prefix, then the sequence within the campaign. */
/**
 * The three letters a venue's card codes start with.
 *
 * Shared by the code itself and by the counter that allocates its numbers, so the two can never
 * disagree about which pile a card belongs to.
 */
export function cardCodePrefix(venueSlug: string): string {
  return venueSlug.replace(/[^a-z]/gi, "").slice(0, 3).toUpperCase().padEnd(3, "X");
}

export function publicCardCode(venueSlug: string, sequence: number): string {
  return `${cardCodePrefix(venueSlug)}-${String(sequence).padStart(4, "0")}`;
}

export type RegistrationFields = { fullName: string; mobile: string; consent: boolean };

/**
 * Who did the agreeing, and in front of whom.
 *
 * There is deliberately no shape meaning "staff ticked it for them". A member of staff saying a
 * customer agreed is not the customer agreeing, and if it is ever questioned, the difference is
 * the only thing that matters. So the customer taps it either way: on their own phone, or on the
 * counter tablet while the staff member who served them is named.
 */
export type ConsentTaking =
  | { method: "self" }
  | { method: "venue_tablet"; staffId: string };

/** The one field a tablet registration must carry that a self-registration must not. */
export function consentStaffId(taking: ConsentTaking): string | null {
  return taking.method === "venue_tablet" ? taking.staffId : null;
}

export type RegistrationCheck =
  | { valid: true; fullName: string; mobile: string }
  | { valid: false; field: "fullName" | "mobile" | "consent"; message: string };

/**
 * UK mobile numbers, kept deliberately forgiving: staff dictate these at a counter.
 * Accepts 07… and +447… with spaces, and stores them as +447…
 */
export function normaliseUkMobile(input: string): string | null {
  const digits = input.replace(/[\s()-]/g, "");
  const match = /^(?:\+44|0044|0)(7\d{9})$/.exec(digits);
  return match ? `+44${match[1]}` : null;
}

export function checkRegistration(fields: RegistrationFields): RegistrationCheck {
  const fullName = fields.fullName.trim().replace(/\s+/g, " ");
  if (fullName.length < 2 || fullName.length > 80) {
    return { valid: false, field: "fullName", message: "Please enter your full name." };
  }
  const mobile = normaliseUkMobile(fields.mobile);
  if (mobile === null) {
    return { valid: false, field: "mobile", message: "Please enter a UK mobile number, such as 07700 900123." };
  }
  if (!fields.consent) {
    return { valid: false, field: "consent", message: "Please tick the box to agree to the privacy notice." };
  }
  return { valid: true, fullName, mobile };
}

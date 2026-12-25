/**
 * What makes an acceptable password here.
 *
 * Length over complexity, which is what the NCSC recommends and what people can actually keep.
 * No forced symbol, no forced digit, no expiry: those rules push people towards "Venue2026!"
 * written on a sticky note beside the tablet, which is worse than a long phrase they remember.
 *
 * The rules are deliberately few, and each one is here because it stops a real way in:
 *   - a minimum length, because short passwords fall to guessing however they are composed
 *   - not the email or the venue name, the two strings an attacker standing in the venue
 *     already knows
 *   - not one of the handful that get tried first
 */

/** Twelve, not eight: this unlocks every customer record the venue holds. */
export const MIN_PASSWORD_LENGTH = 12;

/**
 * The ones that get tried first. A short list on purpose: this is a sanity check at the door,
 * not a substitute for Supabase's own breach checking, and a list long enough to matter belongs
 * in a service rather than compiled into the app.
 */
const OBVIOUS = [
  "password",
  "passw0rd",
  "123456789012",
  "qwertyuiop",
  "letmein",
  "welcome",
  "loyalty",
  "looply",
  "stampcard",
  "admin",
];

export type PasswordCheck =
  | { valid: true; password: string }
  | { valid: false; message: string };

export function checkPassword(
  password: string,
  context: { email?: string; venueName?: string } = {},
): PasswordCheck {
  // Not trimmed: a space is a character like any other, and silently removing one would mean
  // the password someone typed is not the password that was saved.
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      message: `Use at least ${MIN_PASSWORD_LENGTH} characters. A few words you will remember beats a short one you will not.`,
    };
  }
  if (password.length > 200) {
    // Bcrypt-style hashing truncates far below this; the cap is only to stop silly payloads.
    return { valid: false, message: "That is longer than 200 characters." };
  }

  const flat = password.toLowerCase();
  if (OBVIOUS.some((bad) => flat === bad || flat.startsWith(bad))) {
    return { valid: false, message: "That is one of the first passwords anyone would try." };
  }

  const email = context.email?.trim().toLowerCase();
  if (email && (flat === email || flat === email.split("@")[0])) {
    return { valid: false, message: "Your password cannot be your email address." };
  }

  const venue = context.venueName?.trim().toLowerCase();
  if (venue && venue.length > 3 && flat.replace(/\s/g, "") === venue.replace(/\s/g, "")) {
    return { valid: false, message: "Your password cannot be the name of the venue." };
  }

  // A single repeated character, however long. "aaaaaaaaaaaa" passes a length test and nothing else.
  if (new Set(password).size < 5) {
    return { valid: false, message: "That uses too few different characters." };
  }

  return { valid: true, password };
}

/** Whether two entries of a new password agree. Separate so the message is tested. */
export function checkPasswordsMatch(a: string, b: string): PasswordCheck {
  if (a !== b) return { valid: false, message: "The two passwords do not match." };
  return { valid: true, password: a };
}

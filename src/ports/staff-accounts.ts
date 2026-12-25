/**
 * Staff accounts: creating, inviting and removing the thing a person signs in WITH.
 *
 * Kept apart from `StaffAuth`, which is about the person signed in right now. This is the
 * lifecycle around that: a venue signing up needs an account made, a manager adding someone
 * needs them invited, a forgotten password needs a way back in, and someone who leaves needs
 * their account gone.
 *
 * Every method here reaches an identity provider over the network, so every one of them can
 * fail in a way the caller has to handle. None of them ever returns a password, and no
 * implementation may log one.
 */

export type AccountOutcome =
  | { ok: true; authUserId: string }
  | { ok: false; message: string };

export interface StaffAccounts {
  readonly kind: "supabase" | "unavailable";
  /** False until the provider's keys are present. Callers then fall back or refuse. */
  isEnabled(): boolean;

  /**
   * Make an account with a password the person has just chosen. Used when a venue signs itself
   * up, where somebody is sitting at the form and can pick one.
   */
  create(input: { email: string; password: string }): Promise<AccountOutcome>;

  /**
   * Make an account with NO password and email them a link to choose one.
   *
   * Used when a manager adds a member of staff. The manager never sets a password on someone
   * else's behalf: a password a second person has seen is not a password, and "I set it to
   * Venue2026" is how a whole team ends up sharing one.
   */
  invite(input: { email: string; redirectTo: string }): Promise<AccountOutcome>;

  /**
   * Email a link to set a new password.
   *
   * Returns nothing, deliberately. Whether an email has an account is not something an
   * unauthenticated caller may learn, so the screen says the same thing either way.
   */
  sendPasswordReset(input: { email: string; redirectTo: string }): Promise<void>;

  /** Set the password of the person signed in on THIS request. */
  setOwnPassword(password: string): Promise<{ ok: true } | { ok: false; message: string }>;

  /**
   * Remove an account, when the staff row goes.
   *
   * Best effort: their staff row has already gone, and a Supabase user with no staff row cannot
   * reach anything. This is tidying up rather than the control itself.
   */
  remove(authUserId: string): Promise<void>;
}

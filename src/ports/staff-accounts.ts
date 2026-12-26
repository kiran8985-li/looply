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

export type SetupLinkOutcome =
  | {
      ok: true;
      authUserId: string;
      /** One-time, and it expires. Shown on screen and never written to a log or an audit row. */
      link: string;
    }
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
   * Make an account with NO password and hand back a one-time link for choosing one.
   *
   * The link is RETURNED rather than emailed, and that is the point. Supabase's built-in mail
   * sends two messages an hour and only to addresses on the project's own team, so an emailed
   * invite fails outright for a real member of staff until somebody sets up an SMTP provider.
   * It also suits the situation: the person being added is standing at the counter next to the
   * manager, so the link goes on the screen and they scan it.
   *
   * `type` is "invite" for somebody new and "recovery" for somebody who has forgotten their
   * password. Either way the manager never sets a password on another person's behalf: a
   * password a second person has seen is not a password, and "I set it to Venue2026" is how a
   * whole team ends up sharing one.
   */
  createSetupLink(input: {
    email: string;
    type: "invite" | "recovery";
    redirectTo: string;
  }): Promise<SetupLinkOutcome>;

  /**
   * Email a link to set a new password, for somebody who is not standing in the venue.
   *
   * Needs an SMTP provider to reach anybody real; without one Supabase refuses every address
   * outside the project's team. A manager can always hand over a link instead.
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

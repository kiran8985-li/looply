/**
 * Erasing a customer, when they ask to be forgotten.
 *
 * The hard part is that this platform keeps an append-only ledger (CLAUDE.md rule 11): nothing
 * is ever deleted from it, and triggers refuse to let anyone try. That sounds like a direct
 * conflict with a right to erasure, and it is not, because the two are about different things.
 *
 * The ledger records WHAT HAPPENED: a card gained a stamp on a date, and its balance went from
 * three to four. None of that is personal data. The personal data is the name and the mobile
 * number sitting in the customer row, which say WHO the card belongs to. Erasure cuts the second
 * without touching the first. Afterwards the venue still has an honest account of the stamps it
 * gave out, and nobody can tell whose they were.
 *
 * What is destroyed:
 *   - the name and the mobile number, the only two columns that identify a person
 *   - the card's token, so the link on their phone, their bookmark and any printed QR stop
 *     working — the token is the card's authorisation, and they have asked us to let go of them
 *   - any device registrations, which are identifiers for a particular phone
 *
 * What survives, and why it has to:
 *   - the ledger, untouched, because an account that can be edited is not an account
 *   - the card's stamps, visits and redemptions, which are the venue's own record of what it did
 *   - the audit entry naming the staff member who erased, which is how this is kept honest
 *
 * This is not reversible. There is no undo, because an undo would mean we had kept a copy.
 */

/** What the name becomes. Short, obviously not a person, and the same for everyone. */
export const ERASED_NAME = "(erased)";

export type ErasureRefusal =
  | { ok: false; code: "not_found"; message: string }
  | { ok: false; code: "not_a_manager"; message: string }
  | { ok: false; code: "already_erased"; message: string };

export type ErasureCheck = { ok: true } | ErasureRefusal;

/**
 * Whether this staff member may erase this card's customer.
 *
 * Manager-only. Not because a manager is more trustworthy, but because this cannot be undone and
 * a mis-tap at a busy counter should not be able to do it.
 */
export function checkErasure(input: {
  role: "staff" | "manager";
  card: { exists: boolean; erasedAt: Date | null } | null;
}): ErasureCheck {
  if (input.role !== "manager") {
    return {
      ok: false,
      code: "not_a_manager",
      message: "Only a manager can erase a customer. Ask one to do it.",
    };
  }
  if (!input.card || !input.card.exists) {
    return { ok: false, code: "not_found", message: "That card is no longer here." };
  }
  if (input.card.erasedAt) {
    return {
      ok: false,
      code: "already_erased",
      message: "This customer has already been erased. There is nothing left to remove.",
    };
  }
  return { ok: true };
}

/**
 * What a manager is told before they confirm.
 *
 * Written out rather than left to the screen, so the warning is tested and cannot quietly drift
 * into something softer than the truth.
 */
export function erasureWarning(input: {
  customerName: string;
  cardCode: string;
  stamps: number;
  rewardOwed: boolean;
  /** How many cards this person holds here. More than one once a venue has run two campaigns. */
  cardCount?: number;
}): string[] {
  const cards = input.cardCount ?? 1;
  const lines = [
    `${input.customerName} (${input.cardCode}) will stop being a person in this system.`,
    "Their name, mobile number and the link to their card are destroyed. This cannot be undone.",
    `The ${input.stamps} ${input.stamps === 1 ? "stamp" : "stamps"} already recorded stay, as an anonymous record. That is what the ledger is for.`,
  ];
  if (cards > 1) {
    // Said out loud, because a manager looking at one card would not otherwise know that the
    // same person's earlier cards go too — and they must, or nothing has really been erased.
    lines.push(
      `This covers all ${cards} of their cards here, including earlier ones. Erasing only this card would leave their name and number on the others.`,
    );
  }
  if (input.rewardOwed) {
    // Said plainly: a manager who erases someone owed a free coffee should know they just made
    // handing it over impossible, because there is no longer anyone to hand it to.
    lines.push("They have a reward waiting. After this there is no way to hand it over.");
  }
  return lines;
}

/** Whether a stored customer row still identifies anybody. */
export function isErased(customer: { erasedAt: Date | null }): boolean {
  return customer.erasedAt !== null;
}

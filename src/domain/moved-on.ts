/**
 * What to tell a customer whose card belongs to a campaign the venue has moved on from.
 *
 * This only became possible when a venue could run a second card, and it is the journey the
 * whole product is for: somebody who collected last year and has come back. Before this, both
 * screens they might land on got it wrong. The check-in page told them "we do not recognise
 * this phone", which is false — we recognise them perfectly, their card is simply from the
 * campaign before. And their own card page said nothing at all, leaving a loyal customer
 * holding a dead card with no way to the live one.
 */

export type MovedOn =
  | { moved: false }
  | {
      moved: true;
      /** The card now running at this venue, to offer them. */
      campaignName: string;
      joinPath: string;
    };

export function movedOnFrom(input: {
  /** The campaign the card in their hand belongs to. */
  cardCampaignId: string;
  /** What the venue is running now, as `currentForVenue` reports it. */
  current: { id: string; name: string } | null;
  currentPhase: "before" | "running" | "ended";
  venueSlug: string;
}): MovedOn {
  if (!input.current) return { moved: false };
  // Same card: nothing has moved on, whatever state it is in.
  if (input.current.id === input.cardCampaignId) return { moved: false };
  // A card that has not opened yet is not something to send somebody to today, and one that
  // has ended is no better than the one they are holding.
  if (input.currentPhase !== "running") return { moved: false };

  return {
    moved: true,
    campaignName: input.current.name,
    joinPath: `/join/${input.venueSlug}`,
  };
}

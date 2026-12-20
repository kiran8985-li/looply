/**
 * Editing a campaign's dates and stamp labels (manager only).
 *
 * The dangerous edit is the stamp count: lowering it below what a customer already holds would
 * break rule 3 and be refused by the database trigger anyway, so it is checked here first and
 * explained in words a manager can act on.
 */

import type { Campaign } from "../types";

export type CampaignEdit = {
  name: string;
  startsAt: Date;
  endsAt: Date;
  stampCount: number;
  stampLabels: string[];
};

export type CampaignEditOutcome =
  | { ok: true; edit: CampaignEdit }
  | { ok: false; field: keyof CampaignEdit; message: string }
  /**
   * The edit is sound, but saving it would throw away labels the manager has not said goodbye
   * to. Nothing is written until they confirm.
   */
  | { ok: false; field: "stampLabels"; needsConfirmation: true; dropping: string[]; message: string };

export type CampaignEditContext = {
  /** The most stamps any card on this campaign currently holds. */
  highestStampsHeld: number;
};

/**
 * The labels that would be lost by shortening the card: the ones past the new stamp count that
 * actually say something. A blank one is nothing to mourn.
 */
export function labelsDroppedBy(stampCount: number, stampLabels: string[]): string[] {
  return stampLabels
    .slice(Math.max(0, stampCount))
    .map((label) => label.trim())
    .filter((label) => label.length > 0);
}

export function checkCampaignEdit(
  input: {
    name: string;
    startsAt: string;
    endsAt: string;
    stampCount: number;
    stampLabels: string[];
    /** Set when the manager has seen which labels would go and said yes. */
    confirmDroppedLabels?: boolean;
  },
  context: CampaignEditContext,
): CampaignEditOutcome {
  const name = input.name.trim();
  if (name.length < 2 || name.length > 60) {
    return { ok: false, field: "name", message: "Give the campaign a name of 2 to 60 characters." };
  }

  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  if (Number.isNaN(startsAt.getTime())) {
    return { ok: false, field: "startsAt", message: "That start date is not a date." };
  }
  if (Number.isNaN(endsAt.getTime())) {
    return { ok: false, field: "endsAt", message: "That end date is not a date." };
  }
  if (endsAt.getTime() <= startsAt.getTime()) {
    return { ok: false, field: "endsAt", message: "The end must come after the start." };
  }

  if (!Number.isInteger(input.stampCount) || input.stampCount < 1 || input.stampCount > 20) {
    return { ok: false, field: "stampCount", message: "A card can have 1 to 20 stamps." };
  }
  if (input.stampCount < context.highestStampsHeld) {
    return {
      ok: false,
      field: "stampCount",
      message:
        `A customer already holds ${context.highestStampsHeld} stamps, so the card cannot be ` +
        `shortened to ${input.stampCount}. Nobody loses a stamp they have earned.`,
    };
  }

  // Shortening the card throws labels away. A mistyped number should not cost a manager the
  // text they wrote, so this stops once and says exactly what would go.
  const dropping = labelsDroppedBy(input.stampCount, input.stampLabels);
  if (dropping.length > 0 && input.confirmDroppedLabels !== true) {
    const list = dropping.map((label) => `“${label}”`).join(", ");
    return {
      ok: false,
      field: "stampLabels",
      needsConfirmation: true,
      dropping,
      message:
        `Shortening the card to ${input.stampCount} stamps removes ${dropping.length} ` +
        `label${dropping.length === 1 ? "" : "s"}: ${list}. Confirm below to go ahead.`,
    };
  }

  const stampLabels = input.stampLabels
    .slice(0, input.stampCount)
    .map((label) => label.trim().slice(0, 60));
  while (stampLabels.length < input.stampCount) {
    stampLabels.push(`Stamp ${stampLabels.length + 1}`);
  }
  if (stampLabels.some((label) => label.length === 0)) {
    return { ok: false, field: "stampLabels", message: "Every stamp needs a label." };
  }

  return { ok: true, edit: { name, startsAt, endsAt, stampCount: input.stampCount, stampLabels } };
}

/** What changed, for the audit log. Only the fields that actually moved. */
export function campaignChanges(before: Campaign, after: CampaignEdit): Record<string, unknown> {
  const changes: Record<string, unknown> = {};
  if (before.name !== after.name) changes.name = { from: before.name, to: after.name };
  if (before.startsAt.getTime() !== after.startsAt.getTime()) {
    changes.startsAt = { from: before.startsAt.toISOString(), to: after.startsAt.toISOString() };
  }
  if (before.endsAt.getTime() !== after.endsAt.getTime()) {
    changes.endsAt = { from: before.endsAt.toISOString(), to: after.endsAt.toISOString() };
  }
  if (before.stampCount !== after.stampCount) {
    changes.stampCount = { from: before.stampCount, to: after.stampCount };
  }
  if (before.stampLabels.join("|") !== after.stampLabels.join("|")) {
    changes.stampLabels = { from: [...before.stampLabels], to: [...after.stampLabels] };
  }
  return changes;
}

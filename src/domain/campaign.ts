/** Campaign window rules (CLAUDE.md section 6, rule 4). */

import type { Campaign } from "./types";

export type CampaignPhase = "before" | "running" | "ended";

export function campaignPhase(campaign: Campaign, now: Date): CampaignPhase {
  if (now.getTime() < campaign.startsAt.getTime()) return "before";
  if (now.getTime() > campaign.endsAt.getTime()) return "ended";
  return "running";
}

export function isWithinCampaign(campaign: Campaign, now: Date): boolean {
  return campaignPhase(campaign, now) === "running";
}

/**
 * The stamp labels, padded or trimmed to the campaign's stamp count so a screen can always
 * render exactly `stampCount` rows even if the labels are edited badly.
 */
export function stampLabelsFor(campaign: Campaign): string[] {
  const labels: string[] = [];
  for (let i = 0; i < campaign.stampCount; i += 1) {
    labels.push(campaign.stampLabels[i] ?? `Stamp ${i + 1}`);
  }
  return labels;
}

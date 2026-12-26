import { redirect } from "next/navigation";
import { getContainer } from "@/config/container";
import { scopeOf } from "@/ports/auth";
import { stampLabelsFor } from "@/domain/campaign";
import { sectorAllowsRewards } from "@/domain/services/redeem-reward";
import { formatLocal } from "@/domain/calendar";
import { CampaignForm } from "./CampaignForm";
import { NextCampaign } from "./NextCampaign";

export const dynamic = "force-dynamic";

/** Manager only. The server checks the role again in the action before anything is written. */
export default async function CampaignPage() {
  const { auth, campaigns } = getContainer();
  const staff = await auth.currentStaff();
  if (!staff) redirect("/sign-in");
  if (staff.role !== "manager") {
    return (
      <p className="rounded-xl bg-white p-6 text-sm shadow-sm">
        Only a manager can change the campaign. Ask your manager if the dates or labels need
        editing.
      </p>
    );
  }

  const found = await campaigns.currentForVenue(staff.venueSlug);
  if (!found) {
    return <p className="rounded-xl bg-white p-6 text-sm shadow-sm">This venue has no campaign.</p>;
  }

  const highestStampsHeld = await campaigns.highestStampsHeld(scopeOf(staff), found.campaign.id);

  return (
    <div>
      <h2 className="text-base font-bold">Campaign</h2>
      <p className="mt-1 text-sm text-brand-ink/70">
        Dates and stamp labels for {found.venue.name}. Every change is written to the audit log.
      </p>
      <CampaignForm
        campaign={{
          name: found.campaign.name,
          startsAt: found.campaign.startsAt.toISOString().slice(0, 16),
          endsAt: found.campaign.endsAt.toISOString().slice(0, 16),
          stampCount: found.campaign.stampCount,
          stampLabels: stampLabelsFor(found.campaign),
          rewardLabel: found.campaign.rewardLabel ?? "",
          rewardExpiryDays: found.campaign.rewardExpiryDays,
        }}
        highestStampsHeld={highestStampsHeld}
        rewardsAllowed={sectorAllowsRewards(found.organisation.sector)}
      />

      <NextCampaign
        rewardsAllowed={sectorAllowsRewards(found.organisation.sector)}
        // The day after this one ends: the obvious answer, already filled in.
        suggestedStart={new Date(found.campaign.endsAt.getTime() + 86_400_000)
          .toISOString()
          .slice(0, 16)}
        current={{
          name: found.campaign.name,
          endsAt: formatLocal(found.campaign.endsAt, found.venue.timeZone),
        }}
      />
    </div>
  );
}

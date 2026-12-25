import { getContainer } from "@/config/container";
import { NewCustomerPanel } from "./NewCustomerPanel";

export const dynamic = "force-dynamic";

export default async function NewCustomerPage() {
  const c = getContainer();
  const staff = await c.auth.currentStaff();
  if (!staff) return null;

  const found = await c.campaigns.currentForVenue(staff.venueSlug);

  return (
    <div className="space-y-5">
      <header>
        <h2 className="text-xl font-bold">New customer</h2>
        <p className="mt-1 text-sm text-merkur-deep/70">
          Type their details, then turn the tablet around so they can agree and scan.
        </p>
      </header>

      {found ? (
        <NewCustomerPanel
          disclaimer={found.organisation.disclaimer}
          venueLabel={`${staff.organisationName} · ${staff.venueName}`}
          staffName={staff.name}
          stampCount={found.campaign.stampCount}
        />
      ) : (
        <p className="rounded-2xl bg-white p-5 text-sm text-merkur-deep/80 shadow-sm">
          There is no campaign running at this venue, so there is no card to give out. A manager
          can start one on the Campaign screen.
        </p>
      )}
    </div>
  );
}

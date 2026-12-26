import { redirect } from "next/navigation";
import { getContainer } from "@/config/container";
import { scopeOf } from "@/ports/auth";
import { BrandingForm } from "./BrandingForm";

export const dynamic = "force-dynamic";

export default async function BrandingPage() {
  const { auth, tenants } = getContainer();
  const staff = await auth.currentStaff();
  if (!staff) redirect("/sign-in");
  if (staff.role !== "manager") redirect("/dashboard");

  const [branding, campaign] = await Promise.all([
    tenants.branding(scopeOf(staff), staff.venueId),
    getContainer().campaigns.currentForVenue(staff.venueSlug),
  ]);
  if (!branding) redirect("/dashboard");

  return (
    <div className="space-y-5">
      <header>
        <h2 className="text-xl font-bold">Settings</h2>
        <p className="mt-1 text-sm text-brand-ink/70">
          Your name, logo and colours, and the two things about this venue the platform must not
          guess.
        </p>
      </header>
      <BrandingForm
        current={branding}
        venueName={staff.venueName}
        stampCount={campaign?.campaign.stampCount ?? 6}
      />
    </div>
  );
}

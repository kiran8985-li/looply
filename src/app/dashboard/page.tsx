import { redirect } from "next/navigation";
import { getContainer } from "@/config/container";
import { scopeOf } from "@/ports/auth";
import { localDate } from "@/domain/calendar";
import { waitedFor } from "@/domain/waiting";
import { PendingList } from "./PendingList";
import { ScanPanel } from "./ScanPanel";
import { Totals } from "./Totals";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  const { auth, visits, dashboard, clock } = getContainer();
  const staff = await auth.currentStaff();
  if (!staff) redirect("/sign-in");

  const today = localDate(clock.now(), staff.venueTimeZone);
  const [pending, totals] = await Promise.all([
    visits.pending(scopeOf(staff), staff.venueSlug),
    dashboard.todayTotals(scopeOf(staff), staff.venueSlug, today),
  ]);

  return (
    <div className="space-y-6">
      <Totals totals={totals} />

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section>
          <h2 className="text-base font-bold">
            Waiting for approval
            {pending.length > 0 ? (
              <span className="ml-2 rounded-full bg-brand-accent px-2.5 py-0.5 text-sm">
                {pending.length}
              </span>
            ) : null}
          </h2>
          <PendingList
            items={pending.map(({ visit, card }) => ({
              visitId: visit.id,
              waiting: waitedFor(visit.requestedAt, clock.now()),
              source: visit.source,
              customerName: card.customer.fullName,
              cardCode: card.card.publicCode,
              stamps: card.card.stamps,
              stampCount: card.campaign.stampCount,
            }))}
          />
        </section>

        <ScanPanel />
      </div>
    </div>
  );
}

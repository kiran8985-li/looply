import { redirect } from "next/navigation";
import { getContainer } from "@/config/container";
import { scopeOf } from "@/ports/auth";
import { localDate } from "@/domain/calendar";
import { PENDING_VISIT_MINUTES } from "@/domain/stamp-rules";
import { lapsingIn, pendingSince, waitedFor } from "@/domain/waiting";
import { PendingList } from "./PendingList";
import { ScanPanel } from "./ScanPanel";
import { Totals } from "./Totals";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  const { auth, visits, dashboard, clock } = getContainer();
  const staff = await auth.currentStaff();
  if (!staff) redirect("/sign-in");

  const now = clock.now();
  const today = localDate(now, staff.venueTimeZone);
  // The same window the approval rule uses, so the queue cannot offer a row that refuses.
  const notBefore = pendingSince(now, PENDING_VISIT_MINUTES);
  const startOfToday = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const [pending, totals, lapsed] = await Promise.all([
    visits.pending(scopeOf(staff), staff.venueSlug, notBefore),
    dashboard.todayTotals(scopeOf(staff), staff.venueSlug, today),
    visits.lapsedToday(scopeOf(staff), staff.venueSlug, { since: startOfToday, notBefore }),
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
          {lapsed > 0 ? (
            <p className="mt-3 rounded-xl bg-brand-ink/5 p-3 text-sm text-brand-ink/70">
              {lapsed} check-in{lapsed === 1 ? "" : "s"} in the last day lapsed before anyone
              approved {lapsed === 1 ? "it" : "them"}. A tap is only good for an hour, so those
              customers need to tap again.
            </p>
          ) : null}

          <PendingList
            items={pending.map(({ visit, card }) => ({
              visitId: visit.id,
              waiting: waitedFor(visit.requestedAt, now),
              lapsing: lapsingIn(visit.requestedAt, now, PENDING_VISIT_MINUTES),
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

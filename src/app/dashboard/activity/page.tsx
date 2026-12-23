import { redirect } from "next/navigation";
import { getContainer } from "@/config/container";
import { scopeOf } from "@/ports/auth";
import { formatLocal } from "@/domain/calendar";
import { VoidButton } from "./VoidButton";

export const dynamic = "force-dynamic";

const KIND_LABEL = {
  registration: { text: "Registered", style: "bg-merkur-deep/10" },
  approved: { text: "Stamp added", style: "bg-merkur-sun/30" },
  rejected: { text: "Rejected", style: "bg-red-100 text-red-800" },
  voided: { text: "Stamp voided", style: "bg-red-100 text-red-800" },
} as const;

export default async function ActivityPage() {
  const { auth, dashboard } = getContainer();
  const staff = await auth.currentStaff();
  if (!staff) redirect("/sign-in");

  const entries = await dashboard.activity(scopeOf(staff), staff.venueSlug, 100);

  return (
    <div>
      <h2 className="text-base font-bold">Activity</h2>
      <p className="mt-1 text-sm text-merkur-deep/70">
        Every registration and decision, newest first.
        {staff.role === "manager" ? " As a manager you can void a stamp given by mistake." : ""}
      </p>

      {entries.length === 0 ? (
        <p className="mt-4 rounded-xl bg-white p-6 text-center text-sm text-merkur-deep/70 shadow-sm">
          Nothing has happened yet.
        </p>
      ) : (
        <ul className="mt-4 space-y-2">
          {entries.map((entry) => {
            const kind = KIND_LABEL[entry.kind];
            return (
              <li key={entry.id} className="rounded-xl bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold">
                      {entry.customerName}{" "}
                      <span className="font-normal text-merkur-deep/70">{entry.cardCode}</span>
                    </p>
                    <p className="mt-1 text-xs text-merkur-deep/60">
                      {formatLocal(entry.at, staff.venueTimeZone)}
                      {entry.staffName ? ` · ${entry.staffName}` : ""}
                      {entry.idChecked ? " · ID checked" : ""}
                      {entry.reason ? ` · ${entry.reason}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-3 py-1 text-xs font-bold ${kind.style}`}>
                      {kind.text}
                    </span>
                    {staff.role === "manager" && entry.kind === "approved" ? (
                      <VoidButton visitId={entry.id} customerName={entry.customerName} />
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

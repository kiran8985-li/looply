import { redirect } from "next/navigation";
import { getContainer } from "@/config/container";

export const dynamic = "force-dynamic";

/** Manager only. The download endpoint checks the role again on the server. */
export default async function ExportPage() {
  const staff = await getContainer().auth.currentStaff();
  if (!staff) redirect("/sign-in");
  if (staff.role !== "manager") {
    return (
      <p className="rounded-xl bg-white p-6 text-sm shadow-sm">
        Only a manager can export customer data.
      </p>
    );
  }

  return (
    <div>
      <h2 className="text-base font-bold">Export</h2>
      <p className="mt-1 text-sm text-brand-ink/70">
        Comma-separated files for {staff.venueName}, for a spreadsheet.
      </p>

      <div className="mt-5 max-w-xl space-y-3">
        <a
          href="/api/export?what=customers"
          className="flex items-center justify-between rounded-xl bg-white p-4 shadow-sm"
        >
          <span>
            <span className="block text-base font-bold">Customers</span>
            <span className="block text-sm text-brand-ink/70">
              Card code, name, mobile, stamps, status, when they registered and consented.
            </span>
          </span>
          <span className="rounded-xl bg-brand-ink px-4 py-2.5 text-sm font-bold text-brand-on-ink">
            Download
          </span>
        </a>

        <a
          href="/api/export?what=ledger"
          className="flex items-center justify-between rounded-xl bg-white p-4 shadow-sm"
        >
          <span>
            <span className="block text-base font-bold">Stamp ledger</span>
            <span className="block text-sm text-brand-ink/70">
              Every movement of every card, in order, with the running balance. Corrections appear
              as their own entries; nothing is ever rewritten.
            </span>
          </span>
          <span className="rounded-xl bg-brand-ink px-4 py-2.5 text-sm font-bold text-brand-on-ink">
            Download
          </span>
        </a>

        <a
          href="/api/export?what=visits"
          className="flex items-center justify-between rounded-xl bg-white p-4 shadow-sm"
        >
          <span>
            <span className="block text-base font-bold">Visits</span>
            <span className="block text-sm text-brand-ink/70">
              Every check-in and decision, with the staff member and the ID-checked tick.
            </span>
          </span>
          <span className="rounded-xl bg-brand-ink px-4 py-2.5 text-sm font-bold text-brand-on-ink">
            Download
          </span>
        </a>
      </div>

      <p className="mt-5 max-w-xl text-xs text-brand-ink/70">
        These files hold customer names and mobile numbers. Keep them as carefully as you would the
        paper cards, and delete them when you are finished. Every download is written to the audit
        log with your name.
      </p>
    </div>
  );
}

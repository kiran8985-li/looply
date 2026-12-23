import Link from "next/link";
import { redirect } from "next/navigation";
import { getContainer } from "@/config/container";
import { scopeOf } from "@/ports/auth";
import { formatLocal } from "@/domain/calendar";

export const dynamic = "force-dynamic";

const STATUS_STYLE: Record<string, string> = {
  active: "bg-merkur-deep/10",
  completed: "bg-merkur-sun/30",
  expired: "bg-red-100 text-red-800",
};

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const { auth, dashboard } = getContainer();
  const staff = await auth.currentStaff();
  if (!staff) redirect("/sign-in");

  const query = (q ?? "").slice(0, 80);
  const customers = await dashboard.searchCustomers(scopeOf(staff), staff.venueSlug, query, 50);

  return (
    <div>
      <h2 className="text-base font-bold">Customers</h2>

      <form action="/dashboard/customers" method="get" className="mt-3 flex gap-2">
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Name, mobile or card code"
          aria-label="Search customers"
          className="w-full rounded-xl border border-merkur-deep/20 bg-white px-3 py-3 text-base"
        />
        <button type="submit" className="rounded-xl bg-merkur-deep px-5 py-3 font-bold text-white">
          Search
        </button>
      </form>

      {customers.length === 0 ? (
        <p className="mt-4 rounded-xl bg-white p-6 text-center text-sm text-merkur-deep/70 shadow-sm">
          {query ? `Nothing matches “${query}”.` : "No customers yet."}
        </p>
      ) : (
        <ul className="mt-4 space-y-2">
          {customers.map((customer) => (
            <li key={customer.cardId} className="rounded-xl bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-base font-bold">{customer.customerName}</p>
                  <p className="text-sm text-merkur-deep/70">
                    {customer.cardCode} · {customer.mobile}
                  </p>
                  <p className="mt-1 text-xs text-merkur-deep/60">
                    {customer.lastVisitAt
                      ? `Last stamp ${formatLocal(customer.lastVisitAt, staff.venueTimeZone)}`
                      : "No stamps yet"}
                    {customer.pending > 0 ? ` · ${customer.pending} waiting for approval` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-lg font-black tabular-nums">
                    {customer.stamps} / {customer.stampCount}
                  </span>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${
                      STATUS_STYLE[customer.status] ?? "bg-merkur-deep/10"
                    }`}
                  >
                    {customer.status}
                  </span>
                  <Link
                    href={`/card/${customer.token}`}
                    className="rounded-lg border-2 border-merkur-deep/20 px-3 py-1.5 text-sm font-bold"
                  >
                    View card
                  </Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

import { redirect } from "next/navigation";
import { getContainer } from "@/config/container";
import { formatLocal } from "@/domain/calendar";
import { rewardState } from "@/domain/services/redeem-reward";
import { scopeOf } from "@/ports/auth";
import { CustomerList, type Reward } from "./CustomerList";

export const dynamic = "force-dynamic";

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const { auth, dashboard, campaigns, clock } = getContainer();
  const staff = await auth.currentStaff();
  if (!staff) redirect("/sign-in");

  const query = (q ?? "").slice(0, 80);
  const [customers, found] = await Promise.all([
    dashboard.searchCustomers(scopeOf(staff), staff.venueSlug, query, 50),
    campaigns.currentForVenue(staff.venueSlug),
  ]);
  const now = clock.now();

  const rows = customers.map((customer) => {
    const reward: Reward = found
      ? rewardState({
          sector: found.organisation.sector,
          card: { stamps: customer.stamps },
          completedAt: customer.completedAt,
          alreadyRedeemed: customer.rewardRedeemed,
          campaign: found.campaign,
          timeZone: staff.venueTimeZone,
          now,
        })
      : { state: "none" };

    return {
      cardId: customer.cardId,
      cardCode: customer.cardCode,
      token: customer.token,
      customerName: customer.customerName,
      mobile: customer.mobile,
      erasedAt: customer.erasedAt
        ? formatLocal(customer.erasedAt, staff.venueTimeZone)
        : null,
      cardCount: customer.cardCount,
      stamps: customer.stamps,
      stampCount: customer.stampCount,
      status: customer.status,
      pending: customer.pending,
      lastVisit: customer.lastVisitAt ? formatLocal(customer.lastVisitAt, staff.venueTimeZone) : null,
      reward,
    };
  });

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
          className="w-full rounded-xl border border-brand-ink/20 bg-white px-3 py-3 text-base"
        />
        <button type="submit" className="rounded-xl bg-brand-ink px-5 py-3 font-bold text-brand-on-ink">
          Search
        </button>
      </form>

      <CustomerList rows={rows} query={query} isManager={staff.role === "manager"} />
    </div>
  );
}

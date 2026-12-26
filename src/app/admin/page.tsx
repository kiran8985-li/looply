import { notFound } from "next/navigation";
import Link from "next/link";
import { getContainer } from "@/config/container";
import { env } from "@/config/env";
import {
  isPlatformAdmin,
  matchesSearch,
  parseAdminEmails,
  platformTotals,
  sortForOperator,
  tenantHealth,
} from "@/domain/platform-admin";

export const dynamic = "force-dynamic";

/**
 * The platform overview: every business on Looply, in aggregate.
 *
 * Two things are deliberate here. Who gets in is decided by an environment variable, so no
 * amount of fiddling inside a tenant's dashboard can ever reach this page. And what it shows is
 * counts and configuration — never a customer's name, mobile or card. An operator does not need
 * to read a café's customer list to run the platform.
 *
 * Anyone who is not an admin gets a 404 rather than a refusal. There is no reason to confirm to
 * a stranger that this address exists.
 */
export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { auth, tenants, clock } = getContainer();
  const staff = await auth.currentStaff();
  const admins = parseAdminEmails(env().PLATFORM_ADMIN_EMAILS);

  if (!isPlatformAdmin(staff?.email, admins)) notFound();

  const now = clock.now();
  const all = await tenants.summariesAcrossTenants(now);
  // Totals describe the platform, not the search: narrowing the list must not change the
  // number of businesses that need a word.
  const totals = platformTotals(all, now);

  const query = ((await searchParams).q ?? "").slice(0, 80);
  const summaries = sortForOperator(
    all.filter((row) => matchesSearch(row, query)),
    now,
  );

  return (
    <main className="mx-auto max-w-5xl px-5 py-8">
      <header>
        <p className="text-xs font-semibold tracking-widest uppercase opacity-60">Looply</p>
        <h1 className="mt-1 text-2xl font-bold">Platform</h1>
        <p className="mt-2 text-sm text-brand-ink/70">
          Every business, in numbers. No customer name, mobile number or card appears on this
          page, and none is read to build it.
        </p>
      </header>

      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          { label: "Businesses", value: totals.tenants },
          { label: "Venues", value: totals.venues },
          { label: "Cards issued", value: totals.cards },
          { label: "Stamps, 30 days", value: totals.recentStamps },
          { label: "Need a word", value: totals.needingAttention },
        ].map((stat) => (
          <div key={stat.label} className="rounded-2xl bg-white p-4 shadow-sm">
            <dt className="text-xs font-semibold tracking-wide text-brand-ink/60 uppercase">
              {stat.label}
            </dt>
            <dd className="mt-1 text-2xl font-black tabular-nums">{stat.value}</dd>
          </div>
        ))}
      </dl>

      <form action="/admin" method="get" className="mt-6 flex gap-2">
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Find a business"
          aria-label="Find a business"
          className="w-full rounded-xl border border-brand-ink/20 bg-white px-3 py-3 text-base"
        />
        <button type="submit" className="rounded-xl bg-brand-ink px-5 py-3 font-bold text-brand-on-ink">
          Search
        </button>
      </form>

      <p className="mt-3 text-xs text-brand-ink/60">
        {query
          ? `${summaries.length} of ${all.length} businesses match “${query}”.`
          : "Those needing a word come first, then the busiest."}
      </p>

      {summaries.length === 0 ? (
        <p className="mt-6 rounded-2xl bg-white p-6 text-center text-sm text-brand-ink/70 shadow-sm">
          {query ? `Nothing matches “${query}”.` : "Nobody has signed up yet."}
        </p>
      ) : (
        <ul className="mt-6 space-y-2">
          {summaries.map((row) => {
            const health = tenantHealth(row, now);
            return (
              <li key={row.organisationId} className="rounded-2xl bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-base font-bold">
                      {row.organisationName}
                      {row.sector === "gambling_betting" ? (
                        <span className="ml-2 rounded-full bg-brand-ink/10 px-2 py-0.5 text-xs font-semibold">
                          betting
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 text-sm text-brand-ink/70">
                      {row.venues} venue{row.venues === 1 ? "" : "s"} · {row.staff} staff ·{" "}
                      {row.cards} card{row.cards === 1 ? "" : "s"} issued
                    </p>
                    <p className="mt-1 text-xs text-brand-ink/60">
                      Signed up {row.createdAt.toISOString().slice(0, 10)}
                      {row.campaignName ? ` · ${row.campaignName}` : ""}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      health.state === "running"
                        ? "bg-brand-accent/30"
                        : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    {health.state === "running" ? "Running" : "Needs a word"}
                  </span>
                </div>
                <p className="mt-2 text-sm text-brand-ink/80">{health.note}</p>
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-6 text-sm text-brand-ink/70">
        <Link href="/dashboard" className="font-semibold underline underline-offset-4">
          Back to your own dashboard
        </Link>
      </p>
    </main>
  );
}

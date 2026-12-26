import Link from "next/link";
import { redirect } from "next/navigation";
import { getContainer } from "@/config/container";
import { brandStyle } from "@/domain/branding";
import { signOutAction } from "./actions";

export const dynamic = "force-dynamic";

const TABS = [
  { href: "/dashboard", label: "Today", managerOnly: false },
  { href: "/dashboard/new-customer", label: "New customer", managerOnly: false },
  { href: "/dashboard/customers", label: "Customers", managerOnly: false },
  { href: "/dashboard/activity", label: "Activity", managerOnly: false },
  { href: "/dashboard/tags", label: "Tags", managerOnly: false },
  { href: "/dashboard/campaign", label: "Campaign", managerOnly: true },
  { href: "/dashboard/settings", label: "Settings", managerOnly: true },
  { href: "/dashboard/export", label: "Export", managerOnly: true },
  { href: "/dashboard/staff", label: "Staff", managerOnly: true },
  { href: "/dashboard/health", label: "Check", managerOnly: true },
] as const;

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const staff = await getContainer().auth.currentStaff();
  if (!staff) redirect("/sign-in");

  return (
    // The tenant's colours, set once. Everything below uses brand-ink and brand-accent and
    // never learns whose they are.
    <div className="min-h-dvh bg-paper" style={brandStyle(staff.organisationBrand)}>
      <header className="bg-brand-ink text-brand-on-ink print:hidden">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="flex items-center gap-3">
            {staff.organisationLogoUri ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={staff.organisationLogoUri}
                alt=""
                width={40}
                height={40}
                className="size-10 rounded-lg bg-current/10 object-contain"
              />
            ) : null}
            <div>
              <p className="text-xs font-semibold tracking-widest uppercase opacity-70">
                {staff.organisationName} · {staff.venueName}
              </p>
              <h1 className="text-lg font-bold">Looply dashboard</h1>
            </div>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="opacity-90">
              {staff.name}
              <span className="ml-2 rounded-full bg-current/15 px-2 py-0.5 text-xs font-semibold capitalize">
                {staff.role}
              </span>
            </span>
            <form action={signOutAction}>
              <button type="submit" className="rounded-lg bg-current/15 px-3 py-1.5 font-semibold">
                Sign out
              </button>
            </form>
          </div>
        </div>
        {/* Wraps on purpose. The dashboard is used on a tablet, where these sit in one row, but
            nine tabs in a fixed row overflow a phone: the last of them end up off the side of
            the screen, unreachable, and the page scrolls sideways. */}
        <nav className="mx-auto flex max-w-5xl flex-wrap gap-1 px-5">
          {TABS.filter((tab) => !tab.managerOnly || staff.role === "manager").map((tab) => (
            <Link
              key={tab.href}
              href={tab.href}
              className="rounded-t-lg px-4 py-2.5 text-sm font-semibold hover:bg-current/10"
            >
              {tab.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-6">{children}</main>
    </div>
  );
}

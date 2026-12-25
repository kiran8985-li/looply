import Link from "next/link";
import { redirect } from "next/navigation";
import { getContainer } from "@/config/container";
import { signOutAction } from "./actions";

export const dynamic = "force-dynamic";

const TABS = [
  { href: "/dashboard", label: "Today", managerOnly: false },
  { href: "/dashboard/new-customer", label: "New customer", managerOnly: false },
  { href: "/dashboard/customers", label: "Customers", managerOnly: false },
  { href: "/dashboard/activity", label: "Activity", managerOnly: false },
  { href: "/dashboard/campaign", label: "Campaign", managerOnly: true },
  { href: "/dashboard/export", label: "Export", managerOnly: true },
  { href: "/dashboard/staff", label: "Staff", managerOnly: true },
  { href: "/dashboard/health", label: "Check", managerOnly: true },
] as const;

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const staff = await getContainer().auth.currentStaff();
  if (!staff) redirect("/sign-in");

  return (
    <div className="min-h-dvh bg-merkur-paper">
      <header className="bg-merkur-deep text-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <p className="text-xs font-semibold tracking-widest uppercase opacity-70">
              {staff.organisationName} · {staff.venueName}
            </p>
            <h1 className="text-lg font-bold">Looply dashboard</h1>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="opacity-90">
              {staff.name}
              <span className="ml-2 rounded-full bg-white/15 px-2 py-0.5 text-xs font-semibold capitalize">
                {staff.role}
              </span>
            </span>
            <form action={signOutAction}>
              <button type="submit" className="rounded-lg bg-white/15 px-3 py-1.5 font-semibold">
                Sign out
              </button>
            </form>
          </div>
        </div>
        <nav className="mx-auto flex max-w-5xl gap-1 px-5">
          {TABS.filter((tab) => !tab.managerOnly || staff.role === "manager").map((tab) => (
            <Link
              key={tab.href}
              href={tab.href}
              className="rounded-t-lg px-4 py-2.5 text-sm font-semibold hover:bg-white/10"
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

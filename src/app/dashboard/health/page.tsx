import { redirect } from "next/navigation";
import { getContainer } from "@/config/container";
import { env } from "@/config/env";
import {
  isDatabaseConfigured,
  isDemoMode,
  isPasswordSignInConfigured,
  isGoogleWalletEnabled,
  isSupabaseAuthConfigured,
} from "@/config/features";

export const dynamic = "force-dynamic";

type Row = {
  label: string;
  state: "ok" | "off" | "bad";
  detail: string;
};

const STATE_STYLE: Record<Row["state"], string> = {
  ok: "bg-brand-accent/30",
  off: "bg-brand-ink/10",
  bad: "bg-red-100 text-red-800",
};

const STATE_WORD: Record<Row["state"], string> = {
  ok: "Working",
  off: "Off",
  bad: "Problem",
};

/**
 * What is configured and what is reachable — manager only.
 *
 * It reports presence and behaviour, never a value: no key, token, connection string or
 * password reaches this page, so a screenshot of it can be sent to anyone safely. That is the
 * whole point of it existing.
 */
export default async function HealthPage() {
  const { auth, health } = getContainer();
  const me = await auth.currentStaff();
  if (!me) redirect("/sign-in");
  if (me.role !== "manager") {
    return (
      <p className="rounded-xl bg-white p-6 text-sm shadow-sm">
        Only a manager can see the system check.
      </p>
    );
  }

  const report = await health.check();
  const e = env();

  const rows: Row[] = [
    {
      label: "Database",
      state: report.databaseOk ? "ok" : "bad",
      detail: report.databaseOk
        ? `${report.appliedMigrations} migrations applied, latest ${report.latestMigration ?? "unknown"}.`
        : report.databaseDetail,
    },
    {
      label: "Staff sign-in",
      // "ok" only with the service role key: Supabase Auth that cannot create an account is
      // half configured, and the screen should say so rather than show a tick.
      state: isPasswordSignInConfigured() ? "ok" : "off",
      detail: isPasswordSignInConfigured()
        ? "Passwords, through Supabase. Accounts can be made, invited and reset."
        : isSupabaseAuthConfigured()
          ? "Supabase Auth can check a password, but SUPABASE_SERVICE_ROLE_KEY is missing, so no account can be created, invited or reset. Add it before anyone signs up."
          : isDemoMode()
            ? "Demo sign-in: an email signs you in, with no password. Not for real customers."
            : process.env.NODE_ENV === "production"
              ? "No Supabase keys, so nobody can sign in on this deployment."
              : "Development sign-in: an email signs you in, with no password.",
    },
    {
      label: "Rate limits",
      // Shared counting needs a database. Without one the app falls back to counting inside
      // each instance, which on a host that runs many of them barely counts at all.
      state: isDatabaseConfigured() ? "ok" : "off",
      detail: isDatabaseConfigured()
        ? "Counted in the database, so every instance shares one window."
        : "Counted in memory only. Each instance limits separately, so a burst spread across them gets through.",
    },
    {
      label: "Google Wallet",
      state: isGoogleWalletEnabled() ? "ok" : "off",
      detail: isGoogleWalletEnabled()
        ? "Issuer id and service account are both set."
        : "Not switched on. The web card carries the stamps on its own.",
    },
    {
      label: "Background work",
      state: report.outboxFailed > 0 ? "bad" : "ok",
      detail:
        report.outboxFailed > 0
          ? `${report.outboxFailed} job(s) were given up on after repeated failures. ` +
            `${report.outboxPending} still waiting.`
          : report.outboxPending === 0
            ? "Nothing waiting. Wallet passes are up to date."
            : `${report.outboxPending} waiting, ${report.outboxDueNow} due now. ` +
              "A drain picks these up; run pnpm outbox:drain if none is scheduled.",
    },
    {
      label: "Stamp ledger",
      state: report.ledgerMismatches === 0 ? "ok" : "bad",
      detail:
        report.ledgerMismatches === 0
          ? `${report.ledgerEntries} movements recorded, and every card's count matches its ledger.`
          : `${report.ledgerMismatches} card(s) hold a count that their ledger does not explain.`,
    },
    {
      label: "Venue time zone",
      state: "ok",
      detail: `${me.venueTimeZone} — “one stamp per day” is counted from midnight here.`,
    },
    {
      label: "Public address",
      state: e.APP_BASE_URL.startsWith("https://") ? "ok" : "off",
      detail: `${e.APP_BASE_URL} — this is what the NFC tags and Wallet links point at.`,
    },
  ];

  return (
    <div>
      <h2 className="text-base font-bold">System check</h2>
      <p className="mt-1 text-sm text-brand-ink/70">
        What is switched on and what is working. No key, password or connection string appears on
        this page, so it is safe to screenshot and send on.
      </p>

      <ul className="mt-4 max-w-2xl space-y-2">
        {rows.map((row) => (
          <li key={row.label} className="rounded-xl bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-base font-bold">{row.label}</p>
                <p className="mt-0.5 text-sm text-brand-ink/80">{row.detail}</p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${STATE_STYLE[row.state]}`}>
                {STATE_WORD[row.state]}
              </span>
            </div>
          </li>
        ))}
      </ul>

      <p className="mt-5 max-w-2xl text-xs text-brand-ink/70">
        &ldquo;Off&rdquo; is not a fault: a Wallet with no keys stays off on purpose, and the web
        card works without it. &ldquo;Problem&rdquo; means something that was meant to work is not.
      </p>
    </div>
  );
}

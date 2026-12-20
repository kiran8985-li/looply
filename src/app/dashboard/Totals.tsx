import type { TodayTotals } from "@/ports/repositories";

const TILES = [
  { key: "registeredCustomers", label: "Registered customers" },
  { key: "visitsToday", label: "Visits today" },
  { key: "pendingVerifications", label: "Pending verifications" },
  { key: "completedCards", label: "Completed cards" },
] as const;

export function Totals({ totals }: { totals: TodayTotals }) {
  return (
    <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {TILES.map((tile) => (
        <div key={tile.key} className="rounded-xl bg-white p-4 shadow-sm">
          <p className="text-3xl font-black tabular-nums">{totals[tile.key]}</p>
          <p className="mt-1 text-xs font-semibold text-merkur-deep/70">{tile.label}</p>
        </div>
      ))}
    </section>
  );
}

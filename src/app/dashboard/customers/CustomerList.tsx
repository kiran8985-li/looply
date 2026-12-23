"use client";

/**
 * The customer list, with the reward a full card is owed.
 *
 * It is one client component holding plain data rather than a server list with client buttons
 * inside it: a render prop cannot cross the server/client boundary, and the row changes the
 * moment a reward is handed over, so the confirmation has to live somewhere that stays mounted.
 */

import Link from "next/link";
import { useActionState } from "react";
import { handOverRewardAction, type RewardState } from "./actions";

export type Reward =
  | { state: "ready"; rewardLabel: string; lapsesOn: string | null }
  | { state: "lapsed"; rewardLabel: string }
  | { state: "collecting" }
  | { state: "none" };

export type Row = {
  cardId: string;
  cardCode: string;
  token: string;
  customerName: string;
  mobile: string;
  stamps: number;
  stampCount: number;
  status: "active" | "completed" | "expired";
  pending: number;
  lastVisit: string | null;
  reward: Reward;
};

const STATUS_STYLE: Record<Row["status"], string> = {
  active: "bg-merkur-deep/10",
  completed: "bg-merkur-sun/30",
  expired: "bg-red-100 text-red-800",
};

export function CustomerList({ rows, query }: { rows: Row[]; query: string }) {
  const [state, submit, busy] = useActionState<RewardState, FormData>(handOverRewardAction, null);

  if (rows.length === 0) {
    return (
      <p className="mt-4 rounded-xl bg-white p-6 text-center text-sm text-merkur-deep/70 shadow-sm">
        {query ? `Nothing matches “${query}”.` : "No customers yet."}
      </p>
    );
  }

  return (
    <>
      {state ? (
        <p
          role="status"
          className={`mt-4 rounded-xl p-3 text-sm font-semibold ${
            state.ok ? "bg-merkur-sun/25" : "bg-red-50 text-red-800"
          }`}
        >
          {state.message}
        </p>
      ) : null}

      <ul className="mt-4 space-y-2">
        {rows.map((row) => (
          <li key={row.cardId} className="rounded-xl bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-base font-bold">{row.customerName}</p>
                <p className="text-sm text-merkur-deep/70">
                  {row.cardCode} · {row.mobile}
                </p>
                <p className="mt-1 text-xs text-merkur-deep/60">
                  {row.lastVisit ? `Last stamp ${row.lastVisit}` : "No stamps yet"}
                  {row.pending > 0 ? ` · ${row.pending} waiting for approval` : ""}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-lg font-black tabular-nums">
                  {row.stamps} / {row.stampCount}
                </span>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${STATUS_STYLE[row.status]}`}
                >
                  {row.status}
                </span>
                <Link
                  href={`/card/${row.token}`}
                  className="rounded-lg border-2 border-merkur-deep/20 px-3 py-1.5 text-sm font-bold"
                >
                  View card
                </Link>
              </div>
            </div>

            {row.reward.state === "ready" ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-merkur-sun/20 p-3">
                <p className="text-sm font-semibold">
                  Reward waiting: {row.reward.rewardLabel}
                  {row.reward.lapsesOn ? (
                    <span className="font-normal text-merkur-deep/70">
                      {" "}
                      · lapses {row.reward.lapsesOn}
                    </span>
                  ) : null}
                </p>
                <form action={submit}>
                  <input type="hidden" name="cardId" value={row.cardId} />
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-xl bg-merkur-sun px-4 py-2.5 text-sm font-bold text-merkur-ink disabled:opacity-60"
                  >
                    {busy ? "Giving…" : `Give ${row.reward.rewardLabel}`}
                  </button>
                </form>
              </div>
            ) : null}

            {row.reward.state === "lapsed" ? (
              <p className="mt-3 rounded-xl bg-merkur-deep/5 p-3 text-sm text-merkur-deep/70">
                {row.reward.rewardLabel} lapsed before it was collected.
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}

"use client";

/**
 * The customer list, with the reward a full card is owed.
 *
 * It is one client component holding plain data rather than a server list with client buttons
 * inside it: a render prop cannot cross the server/client boundary, and the row changes the
 * moment a reward is handed over, so the confirmation has to live somewhere that stays mounted.
 */

import Link from "next/link";
import { useActionState, useState } from "react";
import { erasureWarning } from "@/domain/erasure";
import { eraseCustomerAction, handOverRewardAction, type EraseState, type RewardState } from "./actions";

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
  /** Null once erased: the row stays, the number does not. */
  mobile: string | null;
  erasedAt: string | null;
  cardCount: number;
  stamps: number;
  stampCount: number;
  status: "active" | "completed" | "expired";
  pending: number;
  lastVisit: string | null;
  reward: Reward;
};

/**
 * What a manager sees before erasing someone.
 *
 * Typing the card code is the second confirmation. A plain "Are you sure?" on a counter tablet
 * is two taps in the same place, and this is the one action in the product with no undo.
 */
function ErasePanel({
  row,
  busy,
  submit,
  onCancel,
}: {
  row: Row;
  busy: boolean;
  submit: (form: FormData) => void;
  onCancel: () => void;
}) {
  const [typed, setTyped] = useState("");
  const matches = typed.trim().toUpperCase() === row.cardCode.toUpperCase();

  return (
    <form action={submit} className="mt-3 rounded-xl border-2 border-red-300 bg-red-50 p-4">
      <input type="hidden" name="cardId" value={row.cardId} />
      <h4 className="text-sm font-bold text-red-900">Erase this customer</h4>
      <ul className="mt-2 space-y-1 text-sm text-red-900">
        {erasureWarning({
          customerName: row.customerName,
          cardCode: row.cardCode,
          stamps: row.stamps,
          rewardOwed: row.reward.state === "ready",
          cardCount: row.cardCount,
        }).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>

      <label className="mt-3 block text-sm font-semibold text-red-900" htmlFor={`c-${row.cardId}`}>
        Type {row.cardCode} to confirm
      </label>
      <input
        id={`c-${row.cardId}`}
        name="confirmCode"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        autoComplete="off"
        className="mt-1 w-full max-w-60 rounded-lg border border-red-300 bg-white px-3 py-2 text-base"
      />

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={busy || !matches}
          className="rounded-xl bg-red-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40"
        >
          {busy ? "Erasing…" : "Erase for ever"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xl border-2 border-red-300 px-4 py-2.5 text-sm font-bold text-red-900"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

const STATUS_STYLE: Record<Row["status"], string> = {
  active: "bg-brand-ink/10",
  completed: "bg-brand-accent/30",
  expired: "bg-red-100 text-red-800",
};

export function CustomerList({
  rows,
  query,
  isManager,
}: {
  rows: Row[];
  query: string;
  isManager: boolean;
}) {
  const [state, submit, busy] = useActionState<RewardState, FormData>(handOverRewardAction, null);
  const [erase, eraseSubmit, erasing] = useActionState<EraseState, FormData>(
    eraseCustomerAction,
    null,
  );
  /** The one row whose erasure panel is open. Only ever one: this is not a bulk action. */
  const [erasingCardId, setErasingCardId] = useState<string | null>(null);

  if (rows.length === 0) {
    return (
      <p className="mt-4 rounded-xl bg-white p-6 text-center text-sm text-brand-ink/70 shadow-sm">
        {query ? `Nothing matches “${query}”.` : "No customers yet."}
      </p>
    );
  }

  return (
    <>
      {erase ? (
        <p
          role="status"
          className={`mt-4 rounded-xl p-3 text-sm font-semibold ${
            erase.ok ? "bg-brand-ink/10" : "bg-red-50 text-red-800"
          }`}
        >
          {erase.message}
        </p>
      ) : null}

      {state ? (
        <p
          role="status"
          className={`mt-4 rounded-xl p-3 text-sm font-semibold ${
            state.ok ? "bg-brand-accent/25" : "bg-red-50 text-red-800"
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
                <p className="text-base font-bold">
                  {row.erasedAt ? (
                    <span className="text-brand-ink/50 italic">Erased customer</span>
                  ) : (
                    row.customerName
                  )}
                </p>
                <p className="text-sm text-brand-ink/70">
                  {row.cardCode}
                  {row.mobile ? ` · ${row.mobile}` : ""}
                </p>
                {row.erasedAt ? (
                  <p className="mt-1 text-xs text-brand-ink/60">
                    Erased {row.erasedAt}. The stamps below are what the venue did, kept without
                    anyone&rsquo;s name on them.
                  </p>
                ) : null}
                <p className="mt-1 text-xs text-brand-ink/60">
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
                {row.erasedAt ? null : (
                  <Link
                    href={`/card/${row.token}`}
                    className="rounded-lg border-2 border-brand-ink/20 px-3 py-1.5 text-sm font-bold"
                  >
                    View card
                  </Link>
                )}
              </div>
            </div>

            {row.reward.state === "ready" ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-accent/20 p-3">
                <p className="text-sm font-semibold">
                  Reward waiting: {row.reward.rewardLabel}
                  {row.reward.lapsesOn ? (
                    <span className="font-normal text-brand-ink/70">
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
                    className="rounded-xl bg-brand-accent px-4 py-2.5 text-sm font-bold text-brand-on-accent disabled:opacity-60"
                  >
                    {busy ? "Giving…" : `Give ${row.reward.rewardLabel}`}
                  </button>
                </form>
              </div>
            ) : null}

            {row.reward.state === "lapsed" ? (
              <p className="mt-3 rounded-xl bg-brand-ink/5 p-3 text-sm text-brand-ink/70">
                {row.reward.rewardLabel} lapsed before it was collected.
              </p>
            ) : null}

            {isManager && !row.erasedAt ? (
              erasingCardId === row.cardId ? (
                <ErasePanel
                  row={row}
                  busy={erasing}
                  submit={eraseSubmit}
                  onCancel={() => setErasingCardId(null)}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setErasingCardId(row.cardId)}
                  className="mt-3 text-sm font-semibold text-red-700 underline underline-offset-4"
                >
                  Erase this customer
                </button>
              )
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}

"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { decideAction, type ActionState } from "./actions";

type Item = {
  visitId: string;
  /** Computed on the server: "4 min". Client and server must agree, or React rehydrates wrong. */
  waiting: string;
  source: string;
  customerName: string;
  cardCode: string;
  stamps: number;
  stampCount: number;
  /** Set when this check-in is about to go stale. Null when there is plenty of time. */
  lapsing: string | null;
};

const SOURCE_LABEL: Record<string, string> = {
  registration: "Registered just now",
  nfc: "Tapped the tag",
  qr: "Scanned the QR code",
  staff_scan: "Scanned by staff",
};

export function PendingList({ items }: { items: Item[] }) {
  const router = useRouter();

  // The decided row disappears from the list the moment it is approved, so the action state
  // lives here, in a component that stays mounted. Otherwise React unmounts the row before its
  // result is committed and staff see no confirmation at all.
  const [result, submit, busy] = useActionState<ActionState, FormData>(decideAction, null);

  // Pending check-ins appear without the staff member refreshing the page.
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(timer);
  }, [router]);

  return (
    <>
      {result ? (
        <p
          role="status"
          className={`mt-3 rounded-xl p-3 text-sm font-semibold shadow-sm ${
            result.ok ? "bg-brand-accent/25" : "bg-red-50 text-red-800"
          }`}
        >
          {result.message}
        </p>
      ) : null}

      {items.length === 0 ? (
        <p className="mt-3 rounded-xl bg-white p-6 text-center text-sm text-brand-ink/70 shadow-sm">
          Nothing waiting. Check-ins appear here as customers tap the tag.
        </p>
      ) : (
        <ul className="mt-3 space-y-3">
          {items.map((item) => (
            <PendingRow
              key={item.visitId}
              item={item}
              submit={submit}
              busy={busy}
            />
          ))}
        </ul>
      )}
    </>
  );
}

function PendingRow({
  item,
  submit,
  busy,
}: {
  item: Item;
  submit: (form: FormData) => void;
  busy: boolean;
}) {
  return (
    <li className="rounded-xl bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-base font-bold">{item.customerName}</p>
          <p className="text-sm text-brand-ink/70">
            {item.cardCode} · {item.stamps} / {item.stampCount} stamps
          </p>
          <p className="mt-1 text-xs text-brand-ink/60">
            {SOURCE_LABEL[item.source] ?? item.source} · waiting {item.waiting}
            {item.lapsing ? (
              <span className="ml-1 font-semibold text-amber-800">· {item.lapsing}</span>
            ) : null}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form action={submit} className="flex items-center gap-2">
            <input type="hidden" name="visitId" value={item.visitId} />
            <input type="hidden" name="intent" value="approve" />
            <label className="flex items-center gap-1.5 text-sm font-medium">
              <input type="checkbox" name="idChecked" value="yes" className="size-5" />
              ID checked
            </label>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-brand-ink px-5 py-3 text-base font-bold text-brand-on-ink disabled:opacity-60"
            >
              {busy ? "Adding…" : "Approve"}
            </button>
          </form>
          <form action={submit}>
            <input type="hidden" name="visitId" value={item.visitId} />
            <input type="hidden" name="intent" value="reject" />
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl border-2 border-brand-ink/20 px-4 py-2.5 text-sm font-bold disabled:opacity-60"
            >
              Reject
            </button>
          </form>
        </div>
      </div>
    </li>
  );
}

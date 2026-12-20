"use client";

/** Manager only, and the role is checked again on the server before anything changes. */

import { useActionState, useState } from "react";
import { voidAction, type ActionState } from "../actions";

export function VoidButton({ visitId, customerName }: { visitId: string; customerName: string }) {
  const [open, setOpen] = useState(false);
  const [state, submit, pending] = useActionState<ActionState, FormData>(voidAction, null);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg border-2 border-red-200 px-3 py-1.5 text-sm font-bold text-red-800"
      >
        Void stamp
      </button>
    );
  }

  return (
    <form action={submit} className="w-full max-w-sm space-y-2">
      <input type="hidden" name="visitId" value={visitId} />
      <label htmlFor={`reason-${visitId}`} className="block text-sm font-semibold">
        Why is {customerName}&apos;s stamp being removed?
      </label>
      <input
        id={`reason-${visitId}`}
        name="reason"
        type="text"
        required
        maxLength={200}
        placeholder="Stamped the wrong card"
        className="w-full rounded-xl border border-merkur-deep/20 px-3 py-2.5 text-base"
      />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-xl bg-red-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
        >
          {pending ? "Removing…" : "Confirm void"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-xl border-2 border-merkur-deep/20 px-4 py-2.5 text-sm font-bold"
        >
          Cancel
        </button>
      </div>
      {state && !state.ok ? (
        <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-sm text-red-800">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

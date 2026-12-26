"use client";

import { useActionState } from "react";
import { setPasswordAction, type SetPasswordState } from "./actions";

export function SetPasswordForm() {
  const [state, submit, pending] = useActionState<SetPasswordState, FormData>(
    setPasswordAction,
    null,
  );

  return (
    <form action={submit} className="mt-5 space-y-4">
      {state && !state.ok ? (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-medium text-red-800">
          {state.message}
        </p>
      ) : null}

      <div>
        <label htmlFor="password" className="block text-sm font-semibold">
          New password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          className="mt-1 w-full rounded-xl border border-brand-ink/20 bg-white px-3 py-3 text-base"
        />
      </div>

      <div>
        <label htmlFor="passwordAgain" className="block text-sm font-semibold">
          Again
        </label>
        <input
          id="passwordAgain"
          name="passwordAgain"
          type="password"
          autoComplete="new-password"
          required
          className="mt-1 w-full rounded-xl border border-brand-ink/20 bg-white px-3 py-3 text-base"
        />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-brand-ink px-4 py-3.5 text-base font-bold text-brand-on-ink disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save and continue"}
      </button>
    </form>
  );
}

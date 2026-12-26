"use client";

import { useActionState } from "react";
import { requestPasswordResetAction, type ResetState } from "./actions";

export function ForgotPasswordForm() {
  const [state, submit, pending] = useActionState<ResetState, FormData>(
    requestPasswordResetAction,
    null,
  );

  // Said once, and the same whatever happened: whether an email has an account is not something
  // an unauthenticated visitor may find out by asking.
  if (state?.sent) {
    return (
      <p role="status" className="mt-5 rounded-xl bg-white p-4 text-sm shadow-sm">
        If that email has an account here, a link to set a new password is on its way.
        <br />
        <span className="mt-2 block text-brand-ink/70">
          Nothing arriving? A manager can make you one on the Staff screen and show it to you —
          that works even when this venue has no email set up.
        </span>
      </p>
    );
  }

  return (
    <form action={submit} className="mt-5 space-y-4">
      {state?.message ? (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-medium text-red-800">
          {state.message}
        </p>
      ) : null}
      <div>
        <label htmlFor="email" className="block text-sm font-semibold">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          className="mt-1 w-full rounded-xl border border-brand-ink/20 bg-white px-3 py-3 text-base"
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-brand-ink px-4 py-3.5 text-base font-bold text-brand-on-ink disabled:opacity-60"
      >
        {pending ? "Sending…" : "Send the link"}
      </button>
    </form>
  );
}

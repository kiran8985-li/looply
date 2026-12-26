"use client";

import { useActionState } from "react";
import { signInAction, type ActionState } from "@/app/dashboard/actions";

export function SignInForm({ kind }: { kind: "supabase" | "development" }) {
  const [state, submit, pending] = useActionState<ActionState, FormData>(signInAction, null);

  return (
    <form action={submit} className="mt-6 space-y-4">
      {state && !state.ok ? (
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

      {kind === "supabase" ? (
        <div>
          <label htmlFor="password" className="block text-sm font-semibold">
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className="mt-1 w-full rounded-xl border border-brand-ink/20 bg-white px-3 py-3 text-base"
          />
        </div>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-brand-ink px-4 py-3.5 text-base font-bold text-brand-on-ink disabled:opacity-60"
      >
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}

"use client";

import { useActionState } from "react";
import { signInAction, signInAsAction, type ActionState } from "@/app/dashboard/actions";

type DevStaff = { id: string; name: string; role: string; venueName: string };

export function SignInForm({ kind, staff }: { kind: "supabase" | "development"; staff: DevStaff[] }) {
  const [passwordState, passwordSubmit, passwordPending] = useActionState<ActionState, FormData>(
    signInAction,
    null,
  );
  const [devState, devSubmit, devPending] = useActionState<ActionState, FormData>(signInAsAction, null);

  return (
    <div className="mt-8 space-y-8">
      {kind === "supabase" ? (
        <form action={passwordSubmit} className="space-y-4">
          {passwordState && !passwordState.ok ? (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-medium text-red-800">
              {passwordState.message}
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
              className="mt-1 w-full rounded-xl border border-merkur-deep/20 bg-white px-3 py-3 text-base"
            />
          </div>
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
              className="mt-1 w-full rounded-xl border border-merkur-deep/20 bg-white px-3 py-3 text-base"
            />
          </div>
          <button
            type="submit"
            disabled={passwordPending}
            className="w-full rounded-xl bg-merkur-deep px-4 py-3.5 text-base font-bold text-white disabled:opacity-60"
          >
            {passwordPending ? "Signing in…" : "Sign in"}
          </button>
        </form>
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl border-2 border-dashed border-merkur-deep/25 bg-white p-4">
            <p className="text-sm font-bold">Development sign-in</p>
            <p className="mt-1 text-sm text-merkur-deep/80">
              Supabase Auth is not configured, so there are no passwords yet. Pick a seeded staff
              member to test the dashboard. This screen cannot appear in production.
            </p>
          </div>
          {devState && !devState.ok ? (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-medium text-red-800">
              {devState.message}
            </p>
          ) : null}
          {staff.map((member) => (
            <form key={member.id} action={devSubmit}>
              <input type="hidden" name="staffId" value={member.id} />
              <button
                type="submit"
                disabled={devPending}
                className="flex w-full items-center justify-between rounded-xl bg-white px-4 py-3.5 text-left shadow-sm disabled:opacity-60"
              >
                <span>
                  <span className="block text-base font-semibold">{member.name}</span>
                  <span className="block text-xs text-merkur-deep/70">{member.venueName}</span>
                </span>
                <span className="rounded-full bg-merkur-deep/10 px-3 py-1 text-xs font-bold capitalize">
                  {member.role}
                </span>
              </button>
            </form>
          ))}
        </div>
      )}
    </div>
  );
}

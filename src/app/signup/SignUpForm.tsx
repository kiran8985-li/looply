"use client";

import { useActionState } from "react";
import { MIN_PASSWORD_LENGTH } from "@/domain/passwords";
import { COMMON_TIME_ZONES } from "@/domain/calendar";
import { signUpAction, type SignUpState } from "./actions";

const FIELD =
  "mt-1 w-full rounded-xl border border-merkur-deep/20 bg-white px-3 py-3 text-base";

export function SignUpForm({ withPassword }: { withPassword: boolean }) {
  const [state, submit, pending] = useActionState<SignUpState, FormData>(signUpAction, null);

  return (
    <form action={submit} className="mt-7 space-y-5" noValidate>
      {state ? (
        <p
          role={state.ok ? "status" : "alert"}
          className={`rounded-xl p-3 text-sm font-medium ${
            state.ok ? "bg-merkur-sun/25" : "bg-red-50 text-red-800"
          }`}
        >
          {state.message}
        </p>
      ) : null}

      <div>
        <label htmlFor="organisationName" className="block text-sm font-semibold">
          Business name
        </label>
        <input
          id="organisationName"
          name="organisationName"
          type="text"
          required
          maxLength={60}
          placeholder="The Crown &amp; Anchor"
          aria-invalid={state?.field === "organisationName"}
          className={FIELD}
        />
        <p className="mt-1 text-xs text-merkur-deep/60">Shown on your customers&apos; cards.</p>
      </div>

      <div>
        <label htmlFor="venueName" className="block text-sm font-semibold">
          First venue
        </label>
        <input
          id="venueName"
          name="venueName"
          type="text"
          required
          maxLength={60}
          placeholder="High Street"
          aria-invalid={state?.field === "venueName"}
          className={FIELD}
        />
        <p className="mt-1 text-xs text-merkur-deep/60">You can add more later.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="managerName" className="block text-sm font-semibold">
            Your name
          </label>
          <input
            id="managerName"
            name="managerName"
            type="text"
            required
            maxLength={60}
            autoComplete="name"
            aria-invalid={state?.field === "managerName"}
            className={FIELD}
          />
        </div>
        <div>
          <label htmlFor="managerEmail" className="block text-sm font-semibold">
            Your email
          </label>
          <input
            id="managerEmail"
            name="managerEmail"
            type="email"
            required
            maxLength={120}
            autoComplete="email"
            aria-invalid={state?.field === "managerEmail"}
            className={FIELD}
          />
        </div>
      </div>

      {withPassword ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="password" className="block text-sm font-semibold">
              Choose a password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              autoComplete="new-password"
              aria-invalid={state?.field === "password"}
              className={FIELD}
            />
            <p className="mt-1 text-xs text-merkur-deep/60">
              At least {MIN_PASSWORD_LENGTH} characters. A few words you will remember.
            </p>
          </div>
          <div>
            <label htmlFor="passwordAgain" className="block text-sm font-semibold">
              Again
            </label>
            <input
              id="passwordAgain"
              name="passwordAgain"
              type="password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              autoComplete="new-password"
              aria-invalid={state?.field === "passwordAgain"}
              className={FIELD}
            />
          </div>
        </div>
      ) : null}

      <div>
        <label htmlFor="stampCount" className="block text-sm font-semibold">
          Stamps on a card
        </label>
        <input
          id="stampCount"
          name="stampCount"
          type="number"
          min={1}
          max={20}
          defaultValue={6}
          required
          aria-invalid={state?.field === "stampCount"}
          className="mt-1 w-28 rounded-xl border border-merkur-deep/20 bg-white px-3 py-3 text-base"
        />
        <p className="mt-1 text-xs text-merkur-deep/60">
          Change this, the dates and the wording whenever you like.
        </p>
      </div>

      <div>
        <label htmlFor="timeZone" className="block text-sm font-semibold">
          Your venue&apos;s time zone
        </label>
        <select
          id="timeZone"
          name="timeZone"
          defaultValue="Europe/London"
          aria-invalid={state?.field === "timeZone"}
          className={FIELD}
        >
          {COMMON_TIME_ZONES.map((zone) => (
            <option key={zone} value={zone}>
              {zone.replace("_", " ")}
            </option>
          ))}
        </select>
        <p className="mt-1 text-xs text-merkur-deep/60">
          &ldquo;One stamp per day&rdquo; is counted from midnight here, not in London.
        </p>
      </div>

      <div>
        <label htmlFor="sector" className="block text-sm font-semibold">
          What kind of venue is it?
        </label>
        <select id="sector" name="sector" defaultValue="general" className={FIELD}>
          <option value="general">Café, bar, shop, salon or similar</option>
          <option value="gambling_betting">Betting or gambling venue</option>
        </select>
        <p className="mt-1 text-xs text-merkur-deep/60">
          A betting or gambling venue&apos;s card records visits and redeems nothing. That cannot
          be changed later from the dashboard.
        </p>
      </div>

      <div className="rounded-xl bg-white p-4 shadow-sm">
        <label className="flex gap-3 text-sm">
          <input
            id="consent"
            name="consent"
            type="checkbox"
            value="yes"
            required
            aria-invalid={state?.field === "consent"}
            className="mt-0.5 size-5 shrink-0"
          />
          <span>
            I may hold my customers&apos; names and mobile numbers for this loyalty card, and I
            will show them a privacy notice.
          </span>
        </label>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-merkur-deep px-4 py-4 text-base font-bold text-white disabled:opacity-60"
      >
        {pending ? "Setting it up…" : "Create my loyalty card"}
      </button>
    </form>
  );
}

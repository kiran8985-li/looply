"use client";

import { useActionState } from "react";
import { saveCampaignAction, type ActionState } from "../actions";

type Campaign = {
  name: string;
  startsAt: string;
  endsAt: string;
  stampCount: number;
  stampLabels: string[];
};

export function CampaignForm({
  campaign,
  highestStampsHeld,
}: {
  campaign: Campaign;
  highestStampsHeld: number;
}) {
  const [state, submit, pending] = useActionState<ActionState, FormData>(saveCampaignAction, null);

  return (
    <form action={submit} className="mt-5 max-w-xl space-y-5">
      {state ? (
        <p
          role="status"
          className={`rounded-xl p-3 text-sm font-semibold ${
            state.ok ? "bg-merkur-sun/25" : "bg-red-50 text-red-800"
          }`}
        >
          {state.message}
        </p>
      ) : null}

      <div className="rounded-xl bg-white p-4 shadow-sm">
        <label htmlFor="name" className="block text-sm font-semibold">
          Campaign name
        </label>
        <input
          id="name"
          name="name"
          type="text"
          required
          maxLength={60}
          defaultValue={campaign.name}
          className="mt-1 w-full rounded-xl border border-merkur-deep/20 px-3 py-2.5 text-base"
        />
      </div>

      <div className="grid gap-4 rounded-xl bg-white p-4 shadow-sm sm:grid-cols-2">
        <div>
          <label htmlFor="startsAt" className="block text-sm font-semibold">
            Starts
          </label>
          <input
            id="startsAt"
            name="startsAt"
            type="datetime-local"
            required
            defaultValue={campaign.startsAt}
            className="mt-1 w-full rounded-xl border border-merkur-deep/20 px-3 py-2.5 text-base"
          />
        </div>
        <div>
          <label htmlFor="endsAt" className="block text-sm font-semibold">
            Ends
          </label>
          <input
            id="endsAt"
            name="endsAt"
            type="datetime-local"
            required
            defaultValue={campaign.endsAt}
            className="mt-1 w-full rounded-xl border border-merkur-deep/20 px-3 py-2.5 text-base"
          />
        </div>
        <p className="text-xs text-merkur-deep/60 sm:col-span-2">
          Times are UTC. No stamp can be approved outside these dates.
        </p>
      </div>

      <div className="rounded-xl bg-white p-4 shadow-sm">
        <label htmlFor="stampCount" className="block text-sm font-semibold">
          Stamps on a card
        </label>
        <input
          id="stampCount"
          name="stampCount"
          type="number"
          min={Math.max(1, highestStampsHeld)}
          max={20}
          required
          defaultValue={campaign.stampCount}
          className="mt-1 w-28 rounded-xl border border-merkur-deep/20 px-3 py-2.5 text-base"
        />
        <p className="mt-1 text-xs text-merkur-deep/60">
          {highestStampsHeld > 0
            ? `A customer already holds ${highestStampsHeld}, so it cannot go below that — nobody loses a stamp they have earned.`
            : "No stamps have been given yet."}
        </p>
      </div>

      <fieldset className="rounded-xl bg-white p-4 shadow-sm">
        <legend className="text-sm font-semibold">Stamp labels</legend>
        <p className="mb-3 text-xs text-merkur-deep/60">
          Display text only. The app issues nothing.
        </p>
        <div className="space-y-2">
          {campaign.stampLabels.map((label, index) => (
            <div key={index} className="flex items-center gap-2">
              <span className="w-6 text-sm font-bold tabular-nums text-merkur-deep/60">
                {index + 1}
              </span>
              <input
                name="stampLabels"
                type="text"
                required
                maxLength={60}
                defaultValue={label}
                aria-label={`Stamp ${index + 1} label`}
                className="w-full rounded-xl border border-merkur-deep/20 px-3 py-2 text-base"
              />
            </div>
          ))}
        </div>
      </fieldset>

      <button
        type="submit"
        disabled={pending}
        className="rounded-xl bg-merkur-deep px-6 py-3 text-base font-bold text-white disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save campaign"}
      </button>
    </form>
  );
}

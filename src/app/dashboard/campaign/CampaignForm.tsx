"use client";

import { useActionState, useState } from "react";
import { saveCampaignAction, type ActionState } from "../actions";

type Campaign = {
  name: string;
  startsAt: string;
  endsAt: string;
  stampCount: number;
  stampLabels: string[];
  rewardLabel: string;
  rewardExpiryDays: number | null;
};

export function CampaignForm({
  campaign,
  highestStampsHeld,
  rewardsAllowed,
}: {
  campaign: Campaign;
  highestStampsHeld: number;
  rewardsAllowed: boolean;
}) {
  const [state, submit, pending] = useActionState<ActionState, FormData>(saveCampaignAction, null);
  const [stampCount, setStampCount] = useState(campaign.stampCount);

  // Which of the labels on screen would be thrown away by the count as it stands now.
  const dropping = campaign.stampLabels
    .slice(Math.max(0, stampCount))
    .map((label) => label.trim())
    .filter((label) => label.length > 0);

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
          onChange={(event) => setStampCount(Number(event.target.value))}
          className="mt-1 w-28 rounded-xl border border-merkur-deep/20 px-3 py-2.5 text-base"
        />
        <p className="mt-1 text-xs text-merkur-deep/60">
          {highestStampsHeld > 0
            ? `A customer already holds ${highestStampsHeld}, so it cannot go below that — nobody loses a stamp they have earned.`
            : "No stamps have been given yet."}
        </p>
      </div>

      {dropping.length > 0 || state?.needsConfirmation ? (
        <div className="rounded-xl border-2 border-red-200 bg-red-50 p-4">
          <p className="text-sm font-bold text-red-900">
            {dropping.length > 0
              ? `This removes ${dropping.length} label${dropping.length === 1 ? "" : "s"}.`
              : "This removes labels."}
          </p>
          {dropping.length > 0 ? (
            <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-red-900">
              {dropping.map((label, index) => (
                <li key={`${index}-${label}`}>{label}</li>
              ))}
            </ul>
          ) : null}
          <label className="mt-3 flex items-start gap-2 text-sm font-medium text-red-900">
            <input
              type="checkbox"
              name="confirmDroppedLabels"
              value="yes"
              className="mt-0.5 size-5 shrink-0"
            />
            <span>
              Yes, remove {dropping.length === 1 ? "that label" : "those labels"}. Customers keep
              every stamp they have already earned.
            </span>
          </label>
        </div>
      ) : null}

      {rewardsAllowed ? (
        <div className="rounded-xl bg-white p-4 shadow-sm">
          <label htmlFor="rewardLabel" className="block text-sm font-semibold">
            What a full card earns
          </label>
          <input
            id="rewardLabel"
            name="rewardLabel"
            type="text"
            maxLength={60}
            defaultValue={campaign.rewardLabel}
            placeholder="A free coffee"
            className="mt-1 w-full rounded-xl border border-merkur-deep/20 px-3 py-2.5 text-base"
          />
          <p className="mt-1 text-xs text-merkur-deep/60">
            Staff hand this over and tap a button to record it. Leave it empty to offer nothing.
          </p>

          <label htmlFor="rewardExpiryDays" className="mt-4 block text-sm font-semibold">
            Days to collect it
          </label>
          <input
            id="rewardExpiryDays"
            name="rewardExpiryDays"
            type="number"
            min={1}
            max={3650}
            defaultValue={campaign.rewardExpiryDays ?? ""}
            placeholder="90"
            className="mt-1 w-32 rounded-xl border border-merkur-deep/20 px-3 py-2.5 text-base"
          />
          <p className="mt-1 text-xs text-merkur-deep/60">
            Leave empty and the reward never lapses.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border-2 border-dashed border-merkur-deep/25 bg-white p-4">
          <p className="text-sm font-bold">This card redeems nothing</p>
          <p className="mt-1 text-sm text-merkur-deep/80">
            For a betting or gambling venue the card is a record of visits and hands nothing over.
            That is not a setting on this screen.
          </p>
        </div>
      )}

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

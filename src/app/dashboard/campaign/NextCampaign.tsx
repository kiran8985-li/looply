"use client";

/**
 * Starting the next card, once this one is running out.
 *
 * Deliberately a second, quieter form rather than a button on the one above: editing today's
 * card and starting a different one are not the same act, and a manager should not be able to
 * do the second while meaning the first.
 */

import { useActionState, useState } from "react";
import { startNextCampaignAction, type NewCampaignState } from "../actions";

const FIELD = "mt-1 w-full rounded-xl border border-brand-ink/20 bg-white px-3 py-3 text-base";

export function NextCampaign({
  rewardsAllowed,
  suggestedStart,
  current,
}: {
  rewardsAllowed: boolean;
  /** The day after the current card ends, so the obvious answer is already filled in. */
  suggestedStart: string;
  current: { name: string; endsAt: string } | null;
}) {
  const [state, submit, saving] = useActionState<NewCampaignState, FormData>(
    startNextCampaignAction,
    null,
  );
  const [open, setOpen] = useState(false);

  // Above the branch below, not inside one: the form stays open after it saves, so a message
  // rendered only in the collapsed state was never seen by the person who had just succeeded.
  const saved = state?.ok ? (
    <p role="status" className="mt-3 rounded-xl bg-brand-accent/25 p-3 text-sm font-semibold">
      {state.message}
    </p>
  ) : null;

  if (!open) {
    return (
      <section className="mt-8 rounded-2xl border-2 border-dashed border-brand-ink/20 p-5">
        <h3 className="text-base font-bold">When this card finishes</h3>
        <p className="mt-1 text-sm text-brand-ink/70">
          {current
            ? `“${current.name}” runs until ${current.endsAt}. Set the next one up now and it takes over by itself.`
            : "Set up a card and customers can start collecting."}
        </p>
        {saved}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-3 rounded-xl border-2 border-brand-ink/20 px-4 py-2.5 text-sm font-bold"
        >
          Start the next card
        </button>
      </section>
    );
  }

  return (
    <form action={submit} className="mt-8 rounded-2xl border-2 border-brand-ink/20 p-5">
      <h3 className="text-base font-bold">The next card</h3>
      {saved}
      {state && !state.ok ? (
        <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800">
          {state.message}
        </p>
      ) : null}

      <label className="mt-4 block text-sm font-semibold" htmlFor="next-name">
        Name
      </label>
      <input id="next-name" name="name" maxLength={60} className={FIELD} placeholder="Spring card" />

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-sm font-semibold" htmlFor="next-starts">
            Starts
          </label>
          <input
            id="next-starts"
            name="startsAt"
            type="datetime-local"
            defaultValue={suggestedStart}
            className={FIELD}
          />
        </div>
        <div>
          <label className="block text-sm font-semibold" htmlFor="next-ends">
            Ends
          </label>
          <input id="next-ends" name="endsAt" type="datetime-local" className={FIELD} />
        </div>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-sm font-semibold" htmlFor="next-stamps">
            Stamps on the card
          </label>
          <input
            id="next-stamps"
            name="stampCount"
            type="number"
            min={1}
            max={20}
            defaultValue={6}
            className={FIELD}
          />
        </div>
        {rewardsAllowed ? (
          <div>
            <label className="block text-sm font-semibold" htmlFor="next-reward">
              What a full card earns
            </label>
            <input
              id="next-reward"
              name="rewardLabel"
              maxLength={60}
              className={FIELD}
              placeholder="A free coffee"
            />
          </div>
        ) : (
          <p className="self-end text-sm text-brand-ink/70">
            This venue&rsquo;s card records visits and offers no reward.
          </p>
        )}
      </div>

      <p className="mt-3 text-sm text-brand-ink/70">
        It starts with plain numbered stamps. Once it is running, this screen edits its labels.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-brand-ink px-6 py-3 text-base font-bold text-brand-on-ink disabled:opacity-60"
        >
          {saving ? "Setting it up…" : "Set it up"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-xl border-2 border-brand-ink/20 px-5 py-3 text-base font-bold"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

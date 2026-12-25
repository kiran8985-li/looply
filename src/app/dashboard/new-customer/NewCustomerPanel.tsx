"use client";

/**
 * Registering a customer at the counter, in two halves.
 *
 * Left: what the staff member types. Right: what the customer sees when the tablet is turned
 * round — the privacy notice they agree to, and afterwards the code they scan.
 *
 * The agree control is deliberately a checkbox the customer touches, not something staff can
 * satisfy by typing. It sits under the notice rather than above it, so the notice is on screen
 * before the hand reaches the box.
 */

import { useActionState, useRef, useState } from "react";
import { registerCustomerAction, type RegisterState } from "../actions";

const EMPTY: RegisterState = { ok: false, message: "" };

export function NewCustomerPanel({
  disclaimer,
  venueLabel,
  staffName,
  stampCount,
}: {
  disclaimer: string;
  venueLabel: string;
  staffName: string;
  stampCount: number;
}) {
  const [state, action, pending] = useActionState(registerCustomerAction, EMPTY);
  const [agreed, setAgreed] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  // A card exists: the counter's job is now the handover, so the form gets out of the way.
  if (state.card) {
    return (
      <Handover
        card={state.card}
        message={state.message}
        onNext={() => {
          formRef.current?.reset();
          setAgreed(false);
          // A full reload is the simplest way to clear the action's state for the next customer.
          window.location.reload();
        }}
      />
    );
  }

  return (
    <form ref={formRef} action={action} className="grid gap-5 lg:grid-cols-2">
      <section className="rounded-2xl bg-white p-5 shadow-sm">
        <h3 className="text-sm font-semibold tracking-wide text-merkur-deep/60 uppercase">
          You fill this in
        </h3>

        <label className="mt-4 block text-sm font-semibold" htmlFor="fullName">
          Their name
        </label>
        <input
          id="fullName"
          name="fullName"
          autoComplete="off"
          className="mt-1 w-full rounded-xl border border-merkur-deep/20 px-4 py-3 text-base"
          placeholder="As they say it"
        />
        {state.field === "fullName" ? <Problem>{state.message}</Problem> : null}

        <label className="mt-4 block text-sm font-semibold" htmlFor="mobile">
          Their mobile
        </label>
        <input
          id="mobile"
          name="mobile"
          inputMode="tel"
          autoComplete="off"
          className="mt-1 w-full rounded-xl border border-merkur-deep/20 px-4 py-3 text-base"
          placeholder="07700 900123"
        />
        <p className="mt-1 text-xs text-merkur-deep/60">
          Read it back to them before you save. A wrong number cannot be put right later.
        </p>
        {state.field === "mobile" ? <Problem>{state.message}</Problem> : null}

        <p className="mt-5 text-xs text-merkur-deep/60">
          Serving: <span className="font-semibold">{staffName}</span>. Your name is recorded
          against their agreement.
        </p>
      </section>

      <section className="rounded-2xl border-2 border-merkur-amber bg-white p-5 shadow-sm">
        <h3 className="text-sm font-semibold tracking-wide text-merkur-deep/60 uppercase">
          Turn the tablet around
        </h3>

        <div className="mt-4 rounded-xl bg-merkur-paper p-4">
          <p className="text-sm font-semibold">{venueLabel}</p>
          <p className="mt-2 text-sm text-merkur-deep/80">
            We will keep your name and mobile number to run this loyalty card, and record each
            visit you make. {stampCount} stamps fills a card.
          </p>
          <p className="mt-2 text-sm text-merkur-deep/80">{disclaimer}</p>
          <p className="mt-2 text-sm text-merkur-deep/80">
            Ask any member of staff to see what is held about you, or to delete it.
          </p>
        </div>

        <label
          className={`mt-4 flex cursor-pointer items-start gap-3 rounded-xl border-2 p-4 ${
            agreed ? "border-merkur-amber bg-merkur-amber/10" : "border-merkur-deep/15"
          }`}
        >
          <input
            type="checkbox"
            name="consent"
            value="yes"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="mt-0.5 size-6"
          />
          <span className="text-base font-semibold">
            I agree. <span className="font-normal">(The customer taps this, not staff.)</span>
          </span>
        </label>
        {state.field === "consent" ? <Problem>{state.message}</Problem> : null}

        <button
          type="submit"
          disabled={pending || !agreed}
          className="mt-4 w-full rounded-xl bg-merkur-deep px-5 py-3.5 text-base font-bold text-white disabled:opacity-40"
        >
          {pending ? "Making the card…" : "Make the card"}
        </button>

        {!state.ok && state.message && !state.field ? <Problem>{state.message}</Problem> : null}
      </section>
    </form>
  );
}

function Problem({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="mt-2 text-sm font-semibold text-red-700">
      {children}
    </p>
  );
}

function Handover({
  card,
  message,
  onNext,
}: {
  card: { token: string; publicCode: string; name: string; existing: boolean };
  message: string;
  onNext: () => void;
}) {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="rounded-2xl border-2 border-merkur-amber bg-white p-5 text-center shadow-sm">
        <p role="status" className="text-sm font-semibold text-merkur-deep/70">
          {message}
        </p>
        <h3 className="mt-1 text-xl font-bold">{card.name}</h3>
        <p className="font-mono text-lg font-bold tracking-wider">{card.publicCode}</p>

        {/* The code is fetched as an image so the card address is never in the page source.
            A plain img on purpose: next/image would route this through an optimiser that caches
            it, and one customer's card address must not be cached anywhere. It is also an SVG,
            which that optimiser does not touch, so there is nothing to gain. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/api/card-qr?token=${encodeURIComponent(card.token)}`}
          alt={`QR code for card ${card.publicCode}`}
          width={260}
          height={260}
          className="mx-auto mt-4 size-[260px] rounded-xl border border-merkur-deep/10"
        />
        <p className="mt-3 text-sm font-semibold">Ask them to point their camera at this.</p>
      </section>

      <section className="rounded-2xl bg-white p-5 shadow-sm">
        <h3 className="text-sm font-semibold tracking-wide text-merkur-deep/60 uppercase">
          If they have no phone with them
        </h3>
        <p className="mt-3 text-sm text-merkur-deep/80">
          That is fine — the card works without one. Write{" "}
          <span className="font-mono font-bold">{card.publicCode}</span> on a slip for them, or
          tell them to give their name next time. Staff can find them either way and the stamps
          are kept here.
        </p>

        <h3 className="mt-6 text-sm font-semibold tracking-wide text-merkur-deep/60 uppercase">
          Done?
        </h3>
        <button
          type="button"
          onClick={onNext}
          className="mt-3 w-full rounded-xl bg-merkur-deep px-5 py-3.5 text-base font-bold text-white"
        >
          Next customer
        </button>
        <p className="mt-2 text-xs text-merkur-deep/60">
          This clears the screen. Do it before the next person steps up, so their details are not
          left showing.
        </p>
      </section>
    </div>
  );
}

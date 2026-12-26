"use client";

/**
 * Editing how a tenant looks, with the card beside it.
 *
 * The preview is live and uses the same custom properties the real card does, so what a manager
 * sees while picking a colour is what their customers get. It is also where the readability
 * warning earns its place: a colour can look fine in a swatch and be unreadable as a background.
 */

import { useActionState, useState } from "react";
import {
  MANDATORY_GAMBLING_DISCLAIMER,
  brandStyle,
  contrastWarning,
  normaliseHex,
  DEFAULT_BRAND,
} from "@/domain/branding";
import { saveBrandingAction, type BrandingState } from "./actions";

const FIELD =
  "mt-1 w-full rounded-xl border border-brand-ink/20 bg-white px-3 py-3 text-base";

type Current = {
  organisationName: string;
  venueTimeZone: string;
  venueCountryCode: string;
  sector: "general" | "gambling_betting";
  brandInk: string;
  brandAccent: string;
  logoUri: string | null;
  disclaimer: string;
};

export function BrandingForm({
  current,
  venueName,
  stampCount,
}: {
  current: Current;
  venueName: string;
  stampCount: number;
}) {
  const [state, submit, saving] = useActionState<BrandingState, FormData>(
    saveBrandingAction,
    null,
  );

  const [name, setName] = useState(current.organisationName);
  const [ink, setInk] = useState(current.brandInk);
  const [accent, setAccent] = useState(current.brandAccent);
  const [logo, setLogo] = useState(current.logoUri ?? "");

  const locked = current.sector === "gambling_betting";
  const safeInk = normaliseHex(ink) ?? DEFAULT_BRAND.ink;
  const safeAccent = normaliseHex(accent) ?? DEFAULT_BRAND.accent;
  const liveWarnings = [
    contrastWarning(safeInk, "main"),
    contrastWarning(safeAccent, "highlight"),
  ].filter((line): line is string => line !== null);

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <form action={submit} className="rounded-2xl bg-white p-5 shadow-sm">
        {state ? (
          <p
            role="status"
            className={`mb-4 rounded-xl p-3 text-sm font-semibold ${
              state.ok ? "bg-brand-accent/25" : "bg-red-50 text-red-800"
            }`}
          >
            {state.message}
          </p>
        ) : null}

        {(state?.warnings ?? []).map((line) => (
          <p key={line} className="mb-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            {line}
          </p>
        ))}

        <label className="block text-sm font-semibold" htmlFor="organisationName">
          Business name
        </label>
        <input
          id="organisationName"
          name="organisationName"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={120}
          className={FIELD}
        />

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <ColourField
            id="brandInk"
            label="Main colour"
            hint="The card and the header."
            value={ink}
            onChange={setInk}
          />
          <ColourField
            id="brandAccent"
            label="Highlight colour"
            hint="Stamps and buttons."
            value={accent}
            onChange={setAccent}
          />
        </div>

        {liveWarnings.map((line) => (
          <p key={line} className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            {line}
          </p>
        ))}

        <label className="mt-4 block text-sm font-semibold" htmlFor="logoUri">
          Logo address
        </label>
        <input
          id="logoUri"
          name="logoUri"
          value={logo}
          onChange={(e) => setLogo(e.target.value)}
          placeholder="https://…"
          inputMode="url"
          className={FIELD}
        />
        <p className="mt-1 text-xs text-brand-ink/60">
          Must start with https:// so it loads on a phone. Leave it empty for no logo.
        </p>

        <label className="mt-4 block text-sm font-semibold" htmlFor="disclaimer">
          Disclaimer
        </label>
        <textarea
          id="disclaimer"
          name="disclaimer"
          rows={2}
          defaultValue={locked ? MANDATORY_GAMBLING_DISCLAIMER : current.disclaimer}
          readOnly={locked}
          maxLength={300}
          className={`${FIELD} ${locked ? "bg-brand-ink/5 text-brand-ink/70" : ""}`}
        />
        {locked ? (
          <p className="mt-1 text-xs text-brand-ink/70">
            A betting or gambling venue keeps this wording. It is not a setting, here or
            anywhere else.
          </p>
        ) : (
          <p className="mt-1 text-xs text-brand-ink/60">
            Shown on every card. Leave it empty to use the standard wording.
          </p>
        )}

        <h3 className="mt-7 border-t border-brand-ink/10 pt-5 text-sm font-semibold tracking-wide text-brand-ink/60 uppercase">
          This venue
        </h3>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-semibold" htmlFor="timeZone">
              Time zone
            </label>
            <input
              id="timeZone"
              name="timeZone"
              defaultValue={current.venueTimeZone}
              spellCheck={false}
              className={FIELD}
            />
            <p className="mt-1 text-xs text-brand-ink/60">
              A name like Europe/London. One stamp a day is counted from midnight here.
            </p>
          </div>
          <div>
            <label className="block text-sm font-semibold" htmlFor="countryCode">
              Country
            </label>
            <input
              id="countryCode"
              name="countryCode"
              defaultValue={current.venueCountryCode}
              maxLength={2}
              spellCheck={false}
              className={`${FIELD} font-mono uppercase`}
            />
            <p className="mt-1 text-xs text-brand-ink/60">
              Two letters, such as GB or IE. Used on the Wallet pass for a customer abroad.
            </p>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="mt-5 rounded-xl bg-brand-ink px-6 py-3 text-base font-bold text-brand-on-ink disabled:opacity-60"
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </form>

      <section aria-label="Preview" className="rounded-2xl bg-white p-5 shadow-sm">
        <h3 className="text-sm font-semibold tracking-wide text-brand-ink/60 uppercase">
          What a customer sees
        </h3>
        <div className="mt-4" style={brandStyle({ ink: safeInk, accent: safeAccent })}>
          <div className="rounded-2xl bg-brand-ink p-5 text-brand-on-ink shadow-lg">
            <div className="flex items-start gap-3">
              {logo.startsWith("https://") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={logo}
                  alt=""
                  width={40}
                  height={40}
                  className="size-10 shrink-0 rounded-lg bg-current/10 object-contain"
                />
              ) : null}
              <div>
                <p className="text-xs font-semibold tracking-widest uppercase opacity-70">
                  {name || "Your business"} · {venueName}
                </p>
                <h4 className="mt-1 text-xl font-bold">Loyalty card</h4>
              </div>
            </div>
            <p className="mt-4 text-4xl font-black tabular-nums">2 / {stampCount}</p>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {Array.from({ length: stampCount }, (_, index) => (
              <div
                key={index}
                className={`flex h-14 items-center justify-center rounded-xl text-sm font-bold ${
                  index < 2
                    ? "bg-brand-accent text-brand-on-accent"
                    : "border-2 border-dashed border-brand-ink/20 text-brand-ink/50"
                }`}
              >
                {index + 1}
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

function ColourField({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <div>
      <label className="block text-sm font-semibold" htmlFor={id}>
        {label}
      </label>
      <div className="mt-1 flex items-center gap-2">
        {/* Two controls, one value: the picker for choosing, the text box for pasting a brand
            colour someone has been given as a hex code. */}
        <input
          type="color"
          aria-label={`${label} picker`}
          value={normaliseHex(value) ?? DEFAULT_BRAND.ink}
          onChange={(e) => onChange(e.target.value)}
          className="size-11 shrink-0 cursor-pointer rounded-lg border border-brand-ink/20"
        />
        <input
          id={id}
          name={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={7}
          spellCheck={false}
          className="w-full rounded-xl border border-brand-ink/20 bg-white px-3 py-3 font-mono text-base"
        />
      </div>
      <p className="mt-1 text-xs text-brand-ink/60">{hint}</p>
    </div>
  );
}

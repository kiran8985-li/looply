"use client";

/** Printing has to be asked for by the page, which means a sliver of client code. */
export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="mt-4 rounded-xl bg-brand-ink px-5 py-3 text-base font-bold text-brand-on-ink"
    >
      Print both
    </button>
  );
}

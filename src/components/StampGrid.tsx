/** The six stamps, filled or empty. Labels are display text only; the app issues nothing. */
export function StampGrid({ stamps, labels }: { stamps: number; labels: readonly string[] }) {
  return (
    <ol className="grid grid-cols-3 gap-3" aria-label={`${stamps} of ${labels.length} stamps collected`}>
      {labels.map((label, index) => {
        const filled = index < stamps;
        return (
          <li
            key={`${index}-${label}`}
            className={[
              "flex flex-col items-center justify-center rounded-xl border-2 px-2 py-3 text-center",
              filled
                ? "border-brand-accent bg-brand-accent/15 text-brand-on-accent"
                : "border-dashed border-brand-ink/25 bg-white text-brand-ink/50",
            ].join(" ")}
          >
            <span
              aria-hidden="true"
              className={[
                "mb-1 flex size-8 items-center justify-center rounded-full text-sm font-bold",
                filled ? "bg-brand-accent text-brand-on-accent" : "bg-brand-ink/10 text-brand-ink/50",
              ].join(" ")}
            >
              {filled ? "★" : index + 1}
            </span>
            <span className="text-[11px] leading-tight font-medium">{label}</span>
            <span className="sr-only">{filled ? "collected" : "not collected yet"}</span>
          </li>
        );
      })}
    </ol>
  );
}

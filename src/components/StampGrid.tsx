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
                ? "border-merkur-sun bg-merkur-sun/15 text-merkur-ink"
                : "border-dashed border-merkur-deep/25 bg-white text-merkur-deep/50",
            ].join(" ")}
          >
            <span
              aria-hidden="true"
              className={[
                "mb-1 flex size-8 items-center justify-center rounded-full text-sm font-bold",
                filled ? "bg-merkur-sun text-merkur-ink" : "bg-merkur-deep/10 text-merkur-deep/50",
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

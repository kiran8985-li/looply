import { DEFAULT_DISCLAIMER } from "@/domain/types";

/**
 * Required on every card view and pass (CLAUDE.md section 1). The words belong to the tenant —
 * a gambling venue's safeguard reads as nonsense on a café's card — but there is always some
 * text, and the default is the conservative one.
 */
export function Disclaimer({ text, className = "" }: { text?: string; className?: string }) {
  return (
    <p className={`text-xs font-medium tracking-wide text-merkur-deep/70 ${className}`}>
      {text?.trim() || DEFAULT_DISCLAIMER}
    </p>
  );
}

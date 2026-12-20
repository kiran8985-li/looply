import { VISIT_RECORD_DISCLAIMER } from "@/domain/types";

/** Required on every card view and pass (CLAUDE.md section 1). */
export function Disclaimer({ className = "" }: { className?: string }) {
  return (
    <p className={`text-xs font-medium tracking-wide text-merkur-deep/70 ${className}`}>
      {VISIT_RECORD_DISCLAIMER}
    </p>
  );
}

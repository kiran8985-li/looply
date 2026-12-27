/**
 * How long a check-in has been waiting, in words.
 *
 * Computed on the server and passed down as a string: if the client worked it out from its own
 * clock, the rendered text would differ from the server's and React would report a hydration
 * mismatch. The Today screen refreshes every few seconds, so the label stays current anyway.
 */

export function waitedFor(requestedAt: Date, now: Date): string {
  const seconds = Math.max(0, Math.round((now.getTime() - requestedAt.getTime()) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} h` : `${Math.round(hours / 24)} days`;
}

/**
 * The oldest a pending check-in may be and still be worth showing.
 *
 * The approval rule already refuses anything older (rule 8: a tap is a claim to be standing at
 * the counter NOW). The queue did not know that, so it listed every pending visit ever made:
 * a venue closing at eleven with four unapproved taps opened next morning to four rows that
 * looked like waiting customers, a badge that counted them, and four refusals when staff tried.
 *
 * Both now come from the same constant, so the screen cannot disagree with the rule.
 */
export function pendingSince(now: Date, staleAfterMinutes: number): Date {
  return new Date(now.getTime() - staleAfterMinutes * 60_000);
}

/**
 * A warning when a check-in is about to lapse, or null.
 *
 * Shown because the alternative is a staff member pressing Approve on a row that was fine when
 * the page rendered and being told it is too old.
 */
export function lapsingIn(
  requestedAt: Date,
  now: Date,
  staleAfterMinutes: number,
  warnWithinMinutes = 10,
): string | null {
  const minutesLeft = staleAfterMinutes - (now.getTime() - requestedAt.getTime()) / 60_000;
  if (minutesLeft > warnWithinMinutes) return null;
  if (minutesLeft <= 1) return "lapses in under a minute";
  return `lapses in ${Math.floor(minutesLeft)} min`;
}

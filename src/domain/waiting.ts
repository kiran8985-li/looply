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

/**
 * Europe/London calendar dates.
 *
 * "One stamp per calendar day" means a London day, not a UTC day. In winter London is UTC;
 * in summer it is UTC+1, so 23:30 UTC on 1 July is already 2 July in London. Every day
 * boundary in the stamp rules goes through here.
 *
 * Uses the platform's own time zone data (Intl), so there is no dependency to swap.
 */

import type { LondonDate } from "./types";

const LONDON_PARTS = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The London calendar date of an instant, as `YYYY-MM-DD`. */
export function londonDate(instant: Date): LondonDate {
  if (Number.isNaN(instant.getTime())) {
    throw new RangeError("londonDate: invalid date");
  }
  // en-CA formats as YYYY-MM-DD.
  return LONDON_PARTS.format(instant);
}

/** True when two instants fall on the same London calendar day. */
export function sameLondonDay(a: Date, b: Date): boolean {
  return londonDate(a) === londonDate(b);
}

const LONDON_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isLondonDate(value: string): value is LondonDate {
  return LONDON_DATE_PATTERN.test(value);
}

/** Human-readable London date and time, for screens and pass text. */
export function formatLondon(instant: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(instant);
}

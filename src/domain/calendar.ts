/**
 * Calendar dates in a venue's own time zone.
 *
 * "One stamp per calendar day" is the core rule, and a calendar day is a local thing. A venue in
 * Dubai rolls over five hours before one in London, and a venue in London moves an hour twice a
 * year. Getting this wrong does not fail loudly — it quietly stamps on the wrong day, every day.
 *
 * So the zone is never assumed: every call takes the venue's own IANA zone, and the platform's
 * default is only a fallback for a venue that has not set one.
 *
 * Uses the platform's own time zone data (Intl), so there is no dependency to keep up to date.
 */

import type { CalendarDate } from "./types";

export const DEFAULT_TIME_ZONE = "Europe/London";

const dateFormatters = new Map<string, Intl.DateTimeFormat>();

function dateFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = dateFormatters.get(timeZone);
  if (cached) return cached;
  // en-CA formats as YYYY-MM-DD.
  const made = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  dateFormatters.set(timeZone, made);
  return made;
}

/** True when the platform recognises this IANA zone, e.g. "Europe/London", "Asia/Kolkata". */
export function isKnownTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** The zone to use: the venue's, or the platform default if theirs is missing or unknown. */
export function safeTimeZone(timeZone: string | null | undefined): string {
  return timeZone && isKnownTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE;
}

/** The calendar date of an instant in a venue's zone, as `YYYY-MM-DD`. */
export function localDate(instant: Date, timeZone: string): CalendarDate {
  if (Number.isNaN(instant.getTime())) {
    throw new RangeError("localDate: invalid date");
  }
  return dateFormatter(safeTimeZone(timeZone)).format(instant);
}

/** True when two instants fall on the same calendar day in that zone. */
export function sameLocalDay(a: Date, b: Date, timeZone: string): boolean {
  return localDate(a, timeZone) === localDate(b, timeZone);
}

const CALENDAR_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isCalendarDate(value: string): value is CalendarDate {
  return CALENDAR_DATE_PATTERN.test(value);
}

/** Human-readable local date and time, for screens and pass text. */
export function formatLocal(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: safeTimeZone(timeZone),
    dateStyle: "medium",
    timeStyle: "short",
  }).format(instant);
}

/** A short list for the venue settings screen; any IANA zone is accepted. */
export const COMMON_TIME_ZONES: readonly string[] = [
  "Europe/London",
  "Europe/Dublin",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Madrid",
  "Europe/Lisbon",
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Singapore",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Australia/Sydney",
];

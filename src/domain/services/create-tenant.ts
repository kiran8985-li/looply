/**
 * Signing a new business up: the organisation, its first venue, a campaign to run and the
 * manager who will run it. Plain rules, no framework or database (CLAUDE.md section 4).
 */

import { DEFAULT_TIME_ZONE, isKnownTimeZone } from "../calendar";
import { DEFAULT_DISCLAIMER, type Sector } from "../types";

/** A URL-safe name, e.g. "The Crown & Anchor" becomes "the-crown-anchor". */
export function toSlug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

/** Slugs people must not take, because the app already serves them. */
export const RESERVED_SLUGS: readonly string[] = [
  "api",
  "card",
  "checkin",
  "dashboard",
  "join",
  "signup",
  "sign-in",
  "admin",
  "looply",
  "www",
];

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.includes(slug);
}

/** The default card a new tenant gets: something that works before they change anything. */
export const DEFAULT_STAMP_COUNT = 6;
export { DEFAULT_TIME_ZONE };
export const DEFAULT_CAMPAIGN_DAYS = 90;

export function defaultStampLabels(stampCount: number): string[] {
  return Array.from({ length: stampCount }, (_, i) =>
    i === stampCount - 1 ? "Reward" : `Visit ${i + 1}`,
  );
}

export type SignUpFields = {
  organisationName: string;
  venueName: string;
  managerName: string;
  managerEmail: string;
  stampCount: number;
  /** The venue's IANA zone. "One stamp per day" is measured in it, so it is asked for up front. */
  timeZone: string;
  /** Decides whether this tenant may ever redeem a reward. Asked up front, not a setting later. */
  sector: Sector;
  consent: boolean;
};

export type SignUpPlan = {
  organisationName: string;
  organisationSlug: string;
  venueName: string;
  venueSlug: string;
  timeZone: string;
  sector: Sector;
  disclaimer: string;
  campaignName: string;
  stampCount: number;
  stampLabels: string[];
  startsAt: Date;
  endsAt: Date;
  managerName: string;
  managerEmail: string;
};

export type SignUpCheck =
  | { valid: true; plan: SignUpPlan }
  | { valid: false; field: keyof SignUpFields; message: string };

function checkName(value: string, min = 2, max = 60): string | null {
  const trimmed = value.trim().replace(/\s+/g, " ");
  return trimmed.length >= min && trimmed.length <= max ? trimmed : null;
}

export function checkSignUp(fields: SignUpFields, now: Date): SignUpCheck {
  const organisationName = checkName(fields.organisationName);
  if (!organisationName) {
    return { valid: false, field: "organisationName", message: "Enter your business name." };
  }
  const organisationSlug = toSlug(organisationName);
  if (organisationSlug.length < 2 || isReservedSlug(organisationSlug)) {
    return {
      valid: false,
      field: "organisationName",
      message: "That business name cannot be used as a web address. Try another wording.",
    };
  }

  const venueName = checkName(fields.venueName);
  if (!venueName) {
    return { valid: false, field: "venueName", message: "Enter the name of your first venue." };
  }
  const venueSlug = toSlug(venueName);
  if (venueSlug.length < 2 || isReservedSlug(venueSlug)) {
    return {
      valid: false,
      field: "venueName",
      message: "That venue name cannot be used as a web address. Try another wording.",
    };
  }

  const managerName = checkName(fields.managerName);
  if (!managerName) {
    return { valid: false, field: "managerName", message: "Enter your name." };
  }

  const managerEmail = fields.managerEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(managerEmail)) {
    return { valid: false, field: "managerEmail", message: "Enter a working email address." };
  }

  if (!Number.isInteger(fields.stampCount) || fields.stampCount < 1 || fields.stampCount > 20) {
    return { valid: false, field: "stampCount", message: "A card can have 1 to 20 stamps." };
  }

  // A wrong zone would roll the card over at the wrong hour every day, so an unknown one is
  // refused rather than quietly replaced.
  if (!isKnownTimeZone(fields.timeZone)) {
    return { valid: false, field: "timeZone", message: "Choose the time zone your venue is in." };
  }

  if (fields.sector !== "general" && fields.sector !== "gambling_betting") {
    return { valid: false, field: "sector", message: "Choose what kind of venue this is." };
  }

  if (!fields.consent) {
    return {
      valid: false,
      field: "consent",
      message: "Please confirm you may hold your customers' details.",
    };
  }

  const startsAt = new Date(now.getTime());
  const endsAt = new Date(now.getTime() + DEFAULT_CAMPAIGN_DAYS * 24 * 60 * 60 * 1000);

  return {
    valid: true,
    plan: {
      organisationName,
      organisationSlug,
      venueName,
      venueSlug,
      timeZone: fields.timeZone,
      sector: fields.sector,
      // Starts conservative. A tenant in a gambling venue must keep it; everyone else may edit.
      disclaimer: DEFAULT_DISCLAIMER,
      campaignName: "Loyalty card",
      stampCount: fields.stampCount,
      stampLabels: defaultStampLabels(fields.stampCount),
      startsAt,
      endsAt,
      managerName,
      managerEmail,
    },
  };
}

/** `the-crown`, `the-crown-2`, `the-crown-3`… until one is free. */
export function nextFreeSlug(wanted: string, taken: readonly string[]): string {
  if (!taken.includes(wanted)) return wanted;
  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${wanted}-${n}`;
    if (!taken.includes(candidate)) return candidate;
  }
  throw new Error(`No free slug for "${wanted}".`);
}

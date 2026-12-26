/**
 * Turning a card into the class and object Google expects. Pure functions: no network, no keys,
 * so the shape of every pass is unit-tested.
 */

import { stampLabelsFor } from "@/domain/campaign";
import { stampsLabel } from "@/domain/stamp-rules";
import { DEFAULT_DISCLAIMER } from "@/domain/types";
import type { PassSubject } from "@/ports/wallet";
import type { LoyaltyClassPayload, LoyaltyObjectPayload } from "./types";

/** The tenant's own wording, or the conservative default if they have left it blank. */
function disclaimerFor(subject: PassSubject): string {
  return subject.brand.disclaimer.trim() || DEFAULT_DISCLAIMER;
}

/** `<issuerId>.<suffix>`, with anything Google would reject stripped out. */
export function walletId(issuerId: string, suffix: string): string {
  return `${issuerId}.${suffix.replace(/[^A-Za-z0-9_.-]/g, "-")}`;
}

export function classIdFor(issuerId: string, campaignId: string): string {
  return walletId(issuerId, `campaign-${campaignId}`);
}

export function objectIdFor(issuerId: string, cardId: string): string {
  return walletId(issuerId, `card-${cardId}`);
}

export function buildLoyaltyClass(issuerId: string, subject: PassSubject): LoyaltyClassPayload {
  const labels = stampLabelsFor(subject.campaign);

  return {
    id: classIdFor(issuerId, subject.campaign.id),
    issuerName: subject.brand.organisationName,
    programName: `${subject.campaign.name} card`,
    ...(subject.brand.logoUri
      ? {
          programLogo: {
            sourceUri: { uri: subject.brand.logoUri },
            contentDescription: {
              // The tag describes the wording around it, which this app writes in English. The
              // value itself is whatever the tenant typed and may be any language.
              defaultValue: { language: "en", value: subject.brand.organisationName },
            },
          },
        }
      : {}),
    // Google reviews the design before the pass can be saved by anyone outside the test
    // accounts listed in the Wallet Console.
    reviewStatus: "UNDER_REVIEW",
    hexBackgroundColor: subject.brand.brandInk,
    // The venue's, not ours. A card from a venue in Dublin should not tell a holder it is British.
    countryCode: subject.venueCountryCode,
    accountNameLabel: "Name",
    accountIdLabel: "Card",
    textModulesData: [
      {
        id: "stamps",
        header: "How it works",
        body: labels.map((label, index) => `${index + 1}. ${label}`).join("  ·  "),
      },
      {
        id: "disclaimer",
        header: "Please note",
        // Required on every card view and pass (CLAUDE.md section 1).
        body: disclaimerFor(subject),
      },
    ],
  };
}

/** Google recommends 20 characters or fewer for `accountName`; longer text clips on small screens. */
export const ACCOUNT_NAME_MAX = 20;

/**
 * Shorten a customer's name to fit the pass without a mid-word cut. A long name becomes the
 * first name(s) plus the last name's initial ("Alexander Hamilton-Smythe" -> "Alexander H."),
 * and only a single word that is itself too long is cut, with an ellipsis.
 */
export function shortAccountName(fullName: string, max: number = ACCOUNT_NAME_MAX): string {
  const name = fullName.trim().replace(/\s+/g, " ");
  if (Array.from(name).length <= max) return name;

  const words = name.split(" ");
  if (words.length > 1) {
    const initial = `${Array.from(words[words.length - 1] ?? "")[0] ?? ""}.`;
    for (let keep = words.length - 1; keep >= 1; keep--) {
      const candidate = `${words.slice(0, keep).join(" ")} ${initial}`;
      if (Array.from(candidate).length <= max) return candidate;
    }
  }
  return `${Array.from(name).slice(0, max - 1).join("").trimEnd()}\u2026`;
}

/** The customer's own web card. The token is the card's secret, so this link lives on the object. */
export function webCardUrl(appBaseUrl: string, cardToken: string): string {
  return `${appBaseUrl.replace(/\/+$/, "")}/card/${encodeURIComponent(cardToken)}`;
}

export function buildLoyaltyObject(
  issuerId: string,
  subject: PassSubject,
  options: { appBaseUrl: string },
): LoyaltyObjectPayload {
  const { card, campaign } = subject;

  const visitList =
    subject.approvedDates.length > 0
      ? subject.approvedDates.map((date, index) => `Stamp ${index + 1}: ${date}`).join("  ·  ")
      : "No stamps yet.";

  return {
    id: objectIdFor(issuerId, card.id),
    classId: classIdFor(issuerId, campaign.id),
    state: card.status === "expired" ? "EXPIRED" : card.status === "completed" ? "COMPLETED" : "ACTIVE",
    accountName: shortAccountName(subject.customerName),
    accountId: card.publicCode,
    loyaltyPoints: {
      label: "Stamps",
      // LoyaltyPointsBalance takes string, int, double or money; "2 / 6" needs the string form.
      balance: { string: stampsLabel(card, campaign) },
    },
    barcode: {
      type: "QR_CODE",
      // Staff scan this at the counter. It carries the card token, never a sequential id.
      value: subject.cardToken,
      alternateText: card.publicCode,
    },
    textModulesData: [
      { id: "visits", header: "Your visits", body: visitList },
      { id: "disclaimer", header: "Please note", body: disclaimerFor(subject) },
    ],
    linksModuleData: {
      uris: [
        {
          id: "web-card",
          uri: webCardUrl(options.appBaseUrl, subject.cardToken),
          description: "View your card online",
        },
      ],
    },
    validTimeInterval: {
      // TimeInterval takes DateTime objects, whose `date` is a full ISO 8601 value.
      start: { date: campaign.startsAt.toISOString() },
      end: { date: campaign.endsAt.toISOString() },
    },
  };
}

/**
 * True when everything in `wanted` is already present, with the same values, in `actual`.
 * Google adds fields of its own to what it stores (version, kind, defaults), so an exact
 * comparison would always differ; only the fields we send matter.
 */
export function containsAll(actual: unknown, wanted: unknown): boolean {
  if (Array.isArray(wanted)) {
    return (
      Array.isArray(actual) &&
      actual.length === wanted.length &&
      wanted.every((item, index) => containsAll(actual[index], item))
    );
  }
  if (wanted !== null && typeof wanted === "object") {
    if (actual === null || typeof actual !== "object" || Array.isArray(actual)) return false;
    return Object.entries(wanted).every(([key, value]) =>
      containsAll((actual as Record<string, unknown>)[key], value),
    );
  }
  return actual === wanted;
}

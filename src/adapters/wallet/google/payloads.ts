/**
 * Turning a card into the class and object Google expects. Pure functions: no network, no keys,
 * so the shape of every pass is unit-tested.
 */

import { stampLabelsFor } from "@/domain/campaign";
import { stampsLabel } from "@/domain/stamp-rules";
import { VISIT_RECORD_DISCLAIMER } from "@/domain/types";
import type { PassSubject } from "@/ports/wallet";
import type { LoyaltyClassPayload, LoyaltyObjectPayload } from "./types";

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

export function buildLoyaltyClass(
  issuerId: string,
  subject: PassSubject,
  options: { appBaseUrl: string; logoUri?: string },
): LoyaltyClassPayload {
  const labels = stampLabelsFor(subject.campaign);

  return {
    id: classIdFor(issuerId, subject.campaign.id),
    issuerName: `MERKUR ${subject.venueName}`,
    programName: `${subject.campaign.name} card`,
    ...(options.logoUri
      ? {
          programLogo: {
            sourceUri: { uri: options.logoUri },
            contentDescription: {
              defaultValue: { language: "en-GB", value: `MERKUR ${subject.venueName}` },
            },
          },
        }
      : {}),
    // Google reviews the design before the pass can be saved by anyone outside the test
    // accounts listed in the Wallet Console.
    reviewStatus: "UNDER_REVIEW",
    hexBackgroundColor: "#1c2a4a",
    countryCode: "GB",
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
        body: `${VISIT_RECORD_DISCLAIMER} Staff check ID at the door.`,
      },
    ],
  };
}

export function buildLoyaltyObject(issuerId: string, subject: PassSubject): LoyaltyObjectPayload {
  const { card, campaign } = subject;

  const visitList =
    subject.approvedDates.length > 0
      ? subject.approvedDates.map((date, index) => `Stamp ${index + 1}: ${date}`).join("  ·  ")
      : "No stamps yet.";

  return {
    id: objectIdFor(issuerId, card.id),
    classId: classIdFor(issuerId, campaign.id),
    state: card.status === "expired" ? "EXPIRED" : card.status === "completed" ? "COMPLETED" : "ACTIVE",
    accountName: subject.customerName,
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
      { id: "disclaimer", header: "Please note", body: VISIT_RECORD_DISCLAIMER },
    ],
    validTimeInterval: {
      // TimeInterval takes DateTime objects, whose `date` is a full ISO 8601 value.
      start: { date: campaign.startsAt.toISOString() },
      end: { date: campaign.endsAt.toISOString() },
    },
  };
}

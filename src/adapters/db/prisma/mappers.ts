/** Translation between Prisma rows and domain types. Kept in one place for easy swapping. */

import type { Campaign, Card, Visit } from "@/domain/types";
import type { Organisation, Venue } from "@/ports/repositories";

type CampaignRow = {
  id: string;
  name: string;
  startsAt: Date;
  endsAt: Date;
  stampCount: number;
  stampLabels: unknown;
  rewardLabel: string | null;
  rewardExpiryDays: number | null;
};

export function toCampaign(row: CampaignRow): Campaign {
  return {
    id: row.id,
    name: row.name,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    stampCount: row.stampCount,
    stampLabels: Array.isArray(row.stampLabels) ? row.stampLabels.map(String) : [],
    rewardLabel: row.rewardLabel,
    rewardExpiryDays: row.rewardExpiryDays,
  };
}

export function toOrganisation(row: {
  id: string;
  name: string;
  slug: string;
  sector: Organisation["sector"];
  disclaimer: string;
  brandInk: string;
  brandAccent: string;
  logoUri: string | null;
}): Organisation {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    sector: row.sector,
    disclaimer: row.disclaimer,
    brandInk: row.brandInk,
    brandAccent: row.brandAccent,
    logoUri: row.logoUri,
  };
}

export function toVenue(row: {
  id: string;
  organisationId: string;
  name: string;
  slug: string;
  timeZone: string;
  countryCode: string;
  latitude: unknown;
  longitude: unknown;
}): Venue {
  return {
    id: row.id,
    organisationId: row.organisationId,
    timeZone: row.timeZone,
    countryCode: row.countryCode,
    name: row.name,
    slug: row.slug,
    latitude: row.latitude === null || row.latitude === undefined ? null : Number(row.latitude),
    longitude: row.longitude === null || row.longitude === undefined ? null : Number(row.longitude),
  };
}

export function toCard(row: {
  id: string;
  publicCode: string;
  status: Card["status"];
  stamps: number;
}): Card {
  return { id: row.id, publicCode: row.publicCode, status: row.status, stamps: row.stamps };
}

export function toVisit(row: {
  id: string;
  cardId: string;
  source: Visit["source"];
  status: Visit["status"];
  requestedAt: Date;
  decidedAt: Date | null;
  approvedDate: Date | null;
  staffId: string | null;
  idChecked: boolean;
  reason: string | null;
}): Visit {
  return {
    id: row.id,
    cardId: row.cardId,
    source: row.source,
    status: row.status,
    requestedAt: row.requestedAt,
    decidedAt: row.decidedAt,
    // A DATE column comes back as midnight UTC; take the calendar part, never a time zone shift.
    approvedDate: row.approvedDate ? row.approvedDate.toISOString().slice(0, 10) : null,
    staffId: row.staffId,
    idChecked: row.idChecked,
    reason: row.reason,
  };
}

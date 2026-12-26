/** Reading a staff member and their venue, shared by both auth adapters. */

import { prisma } from "@/adapters/db/prisma/client";
import { brandOf } from "@/domain/branding";
import type { StaffMember } from "@/ports/auth";

type Row = {
  id: string;
  authUserId: string;
  name: string;
  email: string | null;
  role: StaffMember["role"];
  organisationId: string;
  venueId: string;
  organisation: {
    name: string;
    brandInk: string | null;
    brandAccent: string | null;
    logoUri: string | null;
  };
  venue: { slug: string; name: string; timeZone: string };
};

function toStaff(row: Row): StaffMember {
  return {
    id: row.id,
    authUserId: row.authUserId,
    name: row.name,
    email: row.email,
    role: row.role,
    organisationId: row.organisationId,
    organisationName: row.organisation.name,
    // Through brandOf, so whatever is in the column reaches the page as two real colours.
    organisationBrand: brandOf(row.organisation),
    organisationLogoUri: row.organisation.logoUri,
    venueId: row.venueId,
    venueSlug: row.venue.slug,
    venueName: row.venue.name,
    venueTimeZone: row.venue.timeZone,
  };
}

export async function staffById(id: string): Promise<StaffMember | null> {
  const row = await prisma.staff.findUnique({ where: { id }, include: { venue: true, organisation: true } });
  return row ? toStaff(row) : null;
}

export async function staffByAuthUserId(authUserId: string): Promise<StaffMember | null> {
  const row = await prisma.staff.findUnique({ where: { authUserId }, include: { venue: true, organisation: true } });
  return row ? toStaff(row) : null;
}

export async function staffByEmail(email: string): Promise<StaffMember | null> {
  const row = await prisma.staff.findUnique({
    where: { email: email.trim().toLowerCase() },
    include: { venue: true, organisation: true },
  });
  return row ? toStaff(row) : null;
}

export async function staffForVenue(venueSlug: string): Promise<StaffMember[]> {
  const rows = await prisma.staff.findMany({
    where: { venue: { slug: venueSlug } },
    include: { venue: true, organisation: true },
    orderBy: { name: "asc" },
  });
  return rows.map(toStaff);
}

export async function allStaff(): Promise<StaffMember[]> {
  const rows = await prisma.staff.findMany({ include: { venue: true, organisation: true }, orderBy: { name: "asc" } });
  return rows.map(toStaff);
}

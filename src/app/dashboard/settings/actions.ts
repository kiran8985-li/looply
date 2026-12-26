"use server";

/**
 * Saving a tenant's own look. Manager-only, checked on the server.
 *
 * The one field here that is not theirs to set is the disclaimer of a betting or gambling
 * venue. The domain replaces it and says so; the database refuses the row outright if anything
 * ever gets past that (CLAUDE.md section 6: enforced in both).
 */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getContainer } from "@/config/container";
import { checkBranding } from "@/domain/branding";
import { checkVenueSettings } from "@/domain/venue-settings";
import { scopeOf } from "@/ports/auth";

export type BrandingState = {
  ok: boolean;
  message: string;
  field?: string;
  warnings?: string[];
} | null;

export async function saveBrandingAction(
  _prev: BrandingState,
  form: FormData,
): Promise<BrandingState> {
  const { auth, tenants, auditLog, clock } = getContainer();
  const staff = await auth.currentStaff();
  if (!staff) redirect("/sign-in");
  if (staff.role !== "manager") {
    return { ok: false, message: "Only a manager can change how this looks." };
  }
  const scope = scopeOf(staff);

  const parsed = z
    .object({
      organisationName: z.string().max(300).default(""),
      brandInk: z.string().max(40).default(""),
      brandAccent: z.string().max(40).default(""),
      logoUri: z.string().max(600).default(""),
      disclaimer: z.string().max(600).default(""),
      timeZone: z.string().max(80).default(""),
      countryCode: z.string().max(8).default(""),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "Check the form and try again." };

  const current = await tenants.branding(scope, staff.venueId);
  if (!current) return { ok: false, message: "That business is no longer here." };

  // The sector comes from the database, never from the form: it decides whether the disclaimer
  // can be edited at all, so taking it from the page would be asking the browser for permission.
  const checked = checkBranding(parsed.data, { sector: current.sector });
  if (!checked.valid) {
    return { ok: false, field: checked.field, message: checked.message };
  }

  const venue = checkVenueSettings({
    timeZone: parsed.data.timeZone || current.venueTimeZone,
    countryCode: parsed.data.countryCode || current.venueCountryCode,
  });
  if (!venue.valid) return { ok: false, field: venue.field, message: venue.message };

  await tenants.saveBranding(scope, checked.value);
  await tenants.saveVenueSettings(scope, staff.venueId, venue.value);

  await auditLog.record({
    staffId: staff.id,
    action: "branding.save",
    targetType: "organisation",
    targetId: staff.organisationId,
    details: {
      brandInk: checked.value.brandInk,
      brandAccent: checked.value.brandAccent,
      logo: checked.value.logoUri ? "set" : "none",
      disclaimerChanged: checked.value.disclaimer !== current.disclaimer,
      timeZone: venue.value.timeZone,
      countryCode: venue.value.countryCode,
    },
    at: clock.now(),
  });

  // Every page: the colours are on the dashboard shell and on the customer's card alike.
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: "Saved. Your card and dashboard use these now.",
    warnings: checked.warnings,
  };
}

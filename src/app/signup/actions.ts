"use server";

/**
 * Creating a tenant. The whole business — organisation, venue, campaign and first manager —
 * goes in one transaction, so a failed sign-up leaves nothing half-made.
 */

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getContainer } from "@/config/container";
import { isSelfServeSignUpOpen } from "@/config/features";
import { checkSignUp, nextFreeSlug } from "@/domain/services/create-tenant";
import { rateLimit } from "@/lib/rate-limit";

export type SignUpState = { ok: boolean; message: string; field?: string } | null;

export async function signUpAction(_prev: SignUpState, form: FormData): Promise<SignUpState> {
  if (!isSelfServeSignUpOpen()) {
    return { ok: false, message: "Sign-up is not open on this deployment." };
  }
  if (!rateLimit("signup", 20, 60 * 60 * 1000).allowed) {
    return { ok: false, message: "Too many sign-ups just now. Please try again shortly." };
  }

  const parsed = z
    .object({
      organisationName: z.string().max(200).default(""),
      venueName: z.string().max(200).default(""),
      managerName: z.string().max(200).default(""),
      managerEmail: z.string().max(200).default(""),
      stampCount: z.coerce.number().int().default(6),
      timeZone: z.string().max(64).default("Europe/London"),
      sector: z.enum(["general", "gambling_betting"]).default("general"),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "Check the form and try again." };

  const { tenants, auth, clock } = getContainer();
  const checked = checkSignUp(
    { ...parsed.data, consent: form.get("consent") === "yes" },
    clock.now(),
  );
  if (!checked.valid) {
    return { ok: false, message: checked.message, field: checked.field };
  }

  if (await tenants.emailTaken(checked.plan.managerEmail)) {
    return {
      ok: false,
      field: "managerEmail",
      message: "There is already an account with that email. Sign in instead.",
    };
  }

  // Two businesses may share a name; their web addresses may not.
  const [organisationSlugs, venueSlugs] = await Promise.all([
    tenants.takenOrganisationSlugs(),
    tenants.takenVenueSlugs(),
  ]);

  const created = await tenants.create({
    ...checked.plan,
    organisationSlug: nextFreeSlug(checked.plan.organisationSlug, organisationSlugs),
    venueSlug: nextFreeSlug(checked.plan.venueSlug, venueSlugs),
    // Supabase Auth owns this id where it is configured. On a demo deployment nothing else
    // uses it, so a random one keeps the column honest.
    authUserId: `signup-${randomUUID()}`,
  });

  if (!auth.signInAs) {
    return {
      ok: true,
      message:
        "Your account is created. Password sign-in through Supabase is not wired up on this " +
        "deployment yet, so ask us to finish setting it up.",
    };
  }
  const signedIn = await auth.signInAs(created.staffId);
  if (!signedIn.ok) return { ok: false, message: signedIn.message };

  redirect("/dashboard?welcome=1");
}

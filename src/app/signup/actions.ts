"use server";

/**
 * Creating a tenant. The whole business — organisation, venue, campaign and first manager —
 * goes in one transaction, so a failed sign-up leaves nothing half-made.
 */

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getContainer } from "@/config/container";
import { env } from "@/config/env";
import { isSelfServeSignUpOpen } from "@/config/features";
import { checkPassword, checkPasswordsMatch } from "@/domain/passwords";
import { checkSignUp, nextFreeSlug } from "@/domain/services/create-tenant";
import { limitKey } from "@/domain/rate-limit";

export type SignUpState = { ok: boolean; message: string; field?: string } | null;

export async function signUpAction(_prev: SignUpState, form: FormData): Promise<SignUpState> {
  if (!isSelfServeSignUpOpen()) {
    return { ok: false, message: "Sign-up is not open on this deployment." };
  }
  const signupLimit = env().SIGNUP_RATE_LIMIT_PER_HOUR;
  if (
    !(await getContainer().rateLimiter.check(limitKey("signup"), signupLimit, 60 * 60 * 1000))
      .allowed
  ) {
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
      password: z.string().max(400).default(""),
      passwordAgain: z.string().max(400).default(""),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "Check the form and try again." };

  const { tenants, auth, accounts, clock } = getContainer();
  const checked = checkSignUp(
    { ...parsed.data, consent: form.get("consent") === "yes" },
    clock.now(),
  );
  if (!checked.valid) {
    return { ok: false, message: checked.message, field: checked.field };
  }

  // Checked before anything is created, so a weak password is caught while the form is still
  // on screen rather than after a business has been made.
  if (accounts.isEnabled()) {
    const match = checkPasswordsMatch(parsed.data.password, parsed.data.passwordAgain);
    if (!match.valid) return { ok: false, field: "passwordAgain", message: match.message };
    const strong = checkPassword(parsed.data.password, {
      email: checked.plan.managerEmail,
      venueName: checked.plan.venueName,
    });
    if (!strong.valid) return { ok: false, field: "password", message: strong.message };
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

  // The account comes first, because it is the part that lives somewhere else. If it fails
  // nothing has been made here yet; if what follows fails, it is removed again below.
  let authUserId = `signup-${randomUUID()}`;
  if (accounts.isEnabled()) {
    const account = await accounts.create({
      email: checked.plan.managerEmail,
      password: parsed.data.password,
    });
    if (!account.ok) return { ok: false, field: "managerEmail", message: account.message };
    authUserId = account.authUserId;
  }

  let created;
  try {
    created = await tenants.create({
      ...checked.plan,
      organisationSlug: nextFreeSlug(checked.plan.organisationSlug, organisationSlugs),
      venueSlug: nextFreeSlug(checked.plan.venueSlug, venueSlugs),
      authUserId,
    });
  } catch (error) {
    // The business could not be made, so the account must not be left behind: it would hold
    // the email address and stop them trying again.
    if (accounts.isEnabled()) await accounts.remove(authUserId);
    throw error;
  }

  if (accounts.isEnabled()) {
    // Straight in with the password they just chose, rather than making them type it again.
    const signedIn = await auth.signIn({
      email: checked.plan.managerEmail,
      password: parsed.data.password,
    });
    if (!signedIn.ok) {
      return {
        ok: true,
        message: "Your business is set up. Sign in with the email and password you just chose.",
      };
    }
    redirect("/dashboard?welcome=1");
  }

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

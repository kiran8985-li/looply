"use server";

/**
 * Managing the people who run a venue. Manager only, checked on the server, and every change is
 * written to the audit log (rule 7).
 */

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getContainer } from "@/config/container";
import { env } from "@/config/env";
import {
  canChangeRole,
  canRemove,
  checkStaffInput,
} from "@/domain/services/manage-staff";
import { scopeOf, type StaffMember } from "@/ports/auth";

export type StaffActionState = {
  ok: boolean;
  message: string;
  field?: string;
  /**
   * A one-time link for choosing a password, to be shown on screen and handed over in person.
   *
   * It is a credential for the length of its life, so it is never put in the audit log, never
   * logged, and never revalidated back onto the page: it exists in this one reply and then the
   * manager dismisses it.
   */
  setupLink?: string;
  setupFor?: string;
} | null;

/**
 * Give somebody a fresh link to set a password, for a manager standing with a member of staff
 * who has forgotten theirs. Manager-only, like everything else on this screen.
 */
export async function newPasswordLinkAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const acting = await requireManager();
  const { staff: staffRepo, accounts, auditLog, clock } = getContainer();
  const scope = scopeOf(acting);

  const parsed = z.object({ staffId: z.string().uuid() }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "That person is no longer on screen." };

  if (!accounts.isEnabled()) {
    return { ok: false, message: "This deployment does not use passwords." };
  }

  const everyone = await staffRepo.list(scope);
  const person = everyone.find((who) => who.id === parsed.data.staffId);
  // Scoped: the list is this tenant's, so an id from anywhere else simply is not in it.
  if (!person?.email) return { ok: false, message: "That person has no email on their account." };

  const made = await accounts.createSetupLink({
    email: person.email,
    type: "recovery",
    redirectTo: new URL("/auth/callback?next=/set-password", env().APP_BASE_URL).toString(),
  });
  if (!made.ok) return { ok: false, message: made.message };

  await auditLog.record({
    staffId: acting.id,
    action: "staff.password_link",
    targetType: "staff",
    targetId: person.id,
    // That a link was made, for whom, by whom. Never the link itself.
    details: {},
    at: clock.now(),
  });

  return {
    ok: true,
    message: `A new password link for ${person.name}. It can only be used once.`,
    setupLink: made.link,
    setupFor: person.name,
  };
}

async function requireManager(): Promise<StaffMember> {
  const staff = await getContainer().auth.currentStaff();
  if (!staff) redirect("/sign-in");
  if (staff.role !== "manager") {
    throw new Error("Only a manager can change who works here.");
  }
  return staff;
}

/**
 * Add, change a role or remove, in one action.
 *
 * One action means one result message. With a separate state per action the screen kept showing
 * whichever fired first — add someone, then change a role, and the stale "can now sign in" was
 * still on screen.
 */
export async function staffAction(
  prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const intent = form.get("intent");
  if (intent === "remove") return removeStaffAction(prev, form);
  if (intent === "role") return setRoleAction(prev, form);
  if (intent === "password-link") return newPasswordLinkAction(prev, form);
  return addStaffAction(prev, form);
}

export async function addStaffAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const acting = await requireManager();
  const { staff: staffRepo, auditLog, clock } = getContainer();
  const scope = scopeOf(acting);

  const parsed = z
    .object({
      name: z.string().max(200).default(""),
      email: z.string().max(200).default(""),
      role: z.enum(["staff", "manager"]).default("staff"),
      venueId: z.string().uuid(),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "Check the details and try again." };

  const checked = checkStaffInput(parsed.data);
  if (!checked.valid) return { ok: false, message: checked.message, field: checked.field };

  if (await staffRepo.emailTakenAnywhere(checked.email)) {
    return {
      ok: false,
      field: "email",
      // Says nothing about whose account it is.
      message: "That email already has an account.",
    };
  }

  // A link to hand over, not a password to issue. A manager setting someone else's password
  // means a password two people know, and in practice one the whole team shares.
  const { accounts } = getContainer();
  let authUserId = `staff-${randomUUID()}`;
  let setupLink: string | undefined;
  if (accounts.isEnabled()) {
    const invited = await accounts.createSetupLink({
      email: checked.email,
      type: "invite",
      redirectTo: new URL("/auth/callback?next=/set-password", env().APP_BASE_URL).toString(),
    });
    if (!invited.ok) return { ok: false, field: "email", message: invited.message };
    authUserId = invited.authUserId;
    setupLink = invited.link;
  }

  let added;
  try {
    added = await staffRepo.add(scope, {
      ...checked,
      venueId: parsed.data.venueId,
      authUserId,
    });
  } catch (error) {
    // Their row could not be made, so the invited account must not be left holding the email.
    if (accounts.isEnabled()) await accounts.remove(authUserId);
    throw error;
  }

  await auditLog.record({
    staffId: acting.id,
    action: "staff.add",
    targetType: "staff",
    targetId: added.id,
    details: { name: added.name, role: added.role, venue: added.venueName },
    at: clock.now(),
  });
  revalidatePath("/dashboard/staff");
  return {
    ok: true,
    message: setupLink
      ? `${added.name} is added. Let them scan this to choose a password.`
      : `${added.name} can now sign in.`,
    // Never written to the audit log, and gone from the screen as soon as it is dismissed.
    setupLink,
    setupFor: added.name,
  };
}

export async function setRoleAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const acting = await requireManager();
  const { staff: staffRepo, auditLog, clock } = getContainer();
  const scope = scopeOf(acting);

  const parsed = z
    .object({ staffId: z.string().uuid(), role: z.enum(["staff", "manager"]) })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "That change is no longer on screen." };

  const everyone = await staffRepo.list(scope);
  const allowed = canChangeRole(everyone, parsed.data.staffId, parsed.data.role);
  if (!allowed.allowed) return { ok: false, message: allowed.message };

  await staffRepo.setRole(scope, parsed.data.staffId, parsed.data.role);
  await auditLog.record({
    staffId: acting.id,
    action: "staff.role",
    targetType: "staff",
    targetId: parsed.data.staffId,
    details: { role: parsed.data.role },
    at: clock.now(),
  });
  revalidatePath("/dashboard/staff");
  return { ok: true, message: "Role updated." };
}

export async function removeStaffAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const acting = await requireManager();
  const { staff: staffRepo, auditLog, clock } = getContainer();
  const scope = scopeOf(acting);

  const parsed = z.object({ staffId: z.string().uuid() }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "That person is no longer on screen." };

  const everyone = await staffRepo.list(scope);
  const allowed = canRemove(everyone, parsed.data.staffId, acting.id);
  if (!allowed.allowed) return { ok: false, message: allowed.message };

  const removed = everyone.find((person) => person.id === parsed.data.staffId);
  const authUserId = await staffRepo.authUserIdOf(scope, parsed.data.staffId);
  await staffRepo.remove(scope, parsed.data.staffId);
  // After the row, not before: losing the account while the row survives would leave someone
  // who is staff here and cannot sign in, which is harder to notice than the other way round.
  if (authUserId) await getContainer().accounts.remove(authUserId);
  await auditLog.record({
    staffId: acting.id,
    action: "staff.remove",
    targetType: "staff",
    targetId: parsed.data.staffId,
    details: { name: removed?.name ?? null },
    at: clock.now(),
  });
  revalidatePath("/dashboard/staff");
  return { ok: true, message: `${removed?.name ?? "That person"} can no longer sign in.` };
}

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

export type StaffActionState = { ok: boolean; message: string; field?: string } | null;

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

  // Invited, not issued a password. A manager setting someone else's password means a password
  // two people know, and in practice one password the whole team shares.
  const { accounts } = getContainer();
  let authUserId = `staff-${randomUUID()}`;
  if (accounts.isEnabled()) {
    const invited = await accounts.invite({
      email: checked.email,
      redirectTo: new URL("/auth/callback?next=/set-password", env().APP_BASE_URL).toString(),
    });
    if (!invited.ok) return { ok: false, field: "email", message: invited.message };
    authUserId = invited.authUserId;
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
    message: accounts.isEnabled()
      ? `${added.name} has been emailed a link to choose a password.`
      : `${added.name} can now sign in.`,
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

"use server";

/**
 * Staff actions. Every one of them checks the signed-in staff member on the server — the UI
 * hiding a button is never the control (CLAUDE.md section 8).
 */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getContainer } from "@/config/container";
import { approveVisit, rejectVisit, scanAndApprove, voidStamp } from "@/domain/services/decide-visit";
import type { StaffMember } from "@/ports/auth";

async function requireStaff(): Promise<StaffMember> {
  const staff = await getContainer().auth.currentStaff();
  if (!staff) redirect("/sign-in");
  return staff;
}

function deps() {
  const c = getContainer();
  return {
    cards: c.cards,
    visits: c.visits,
    auditLog: c.auditLog,
    wallets: c.wallets,
    walletSync: c.walletSync,
    clock: c.clock,
  };
}

export type ActionState = { message: string; ok: boolean } | null;

const idSchema = z.string().uuid();

export async function approveAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  const visitId = idSchema.safeParse(form.get("visitId"));
  if (!visitId.success) return { ok: false, message: "That check-in is no longer on screen." };

  const outcome = await approveVisit(deps(), {
    visitId: visitId.data,
    staff,
    idChecked: form.get("idChecked") === "yes",
  });
  revalidatePath("/dashboard");
  if (!outcome.ok) return { ok: false, message: outcome.message };
  return {
    ok: true,
    message: outcome.completesCard
      ? `${outcome.customerName}: card complete, ${outcome.stamps} / ${outcome.stampCount}.`
      : `${outcome.customerName}: stamp ${outcome.stamps} of ${outcome.stampCount} added.`,
  };
}

export async function rejectAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  const visitId = idSchema.safeParse(form.get("visitId"));
  if (!visitId.success) return { ok: false, message: "That check-in is no longer on screen." };

  const reason = String(form.get("reason") ?? "").trim();
  const outcome = await rejectVisit(deps(), {
    visitId: visitId.data,
    staff,
    reason: reason.length > 0 ? reason.slice(0, 200) : null,
  });
  revalidatePath("/dashboard");
  return { ok: outcome.ok, message: outcome.message };
}

/**
 * Approve or reject, in one action. One action means the Today screen keeps one result message,
 * which survives the row disappearing from the list the moment it is decided.
 */
export async function decideAction(prev: ActionState, form: FormData): Promise<ActionState> {
  return form.get("intent") === "reject" ? rejectAction(prev, form) : approveAction(prev, form);
}

export async function scanAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  const code = String(form.get("code") ?? "").trim();
  if (code.length === 0) return { ok: false, message: "Scan a pass or type a card code." };

  const outcome = await scanAndApprove(deps(), {
    code: code.slice(0, 120),
    staff,
    idChecked: form.get("idChecked") === "yes",
  });
  revalidatePath("/dashboard");
  if (!outcome.ok) return { ok: false, message: outcome.message };
  return {
    ok: true,
    message: `${outcome.customerName}: stamp ${outcome.stamps} of ${outcome.stampCount} added.`,
  };
}

/** Manager only. The role is checked inside voidStamp, on the server. */
export async function voidAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  const visitId = idSchema.safeParse(form.get("visitId"));
  if (!visitId.success) return { ok: false, message: "That visit is no longer on screen." };

  const outcome = await voidStamp(deps(), {
    visitId: visitId.data,
    staff,
    reason: String(form.get("reason") ?? ""),
  });
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/activity");
  return { ok: outcome.ok, message: outcome.message };
}

export async function signInAsAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const auth = getContainer().auth;
  if (!auth.signInAs) return { ok: false, message: "Development sign-in is switched off." };
  const staffId = idSchema.safeParse(form.get("staffId"));
  if (!staffId.success) return { ok: false, message: "Pick a staff member." };
  const result = await auth.signInAs(staffId.data);
  if (!result.ok) return { ok: false, message: result.message };
  redirect("/dashboard");
}

export async function signInAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const auth = getContainer().auth;
  const parsed = z
    .object({ email: z.string().email(), password: z.string().min(1) })
    .safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { ok: false, message: "Enter your email and password." };

  const result = await auth.signIn(parsed.data);
  if (!result.ok) return { ok: false, message: result.message };
  redirect("/dashboard");
}

export async function signOutAction(): Promise<void> {
  await getContainer().auth.signOut();
  redirect("/sign-in");
}

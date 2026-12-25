"use server";

/**
 * Setting your own password, after an invite or a reset link.
 *
 * "Your own" is enforced by Supabase, not by us: the adapter uses the client carrying this
 * request's session, so the password that changes is the one belonging to whoever that session
 * is for. Nothing the browser sends names a user.
 */

import { redirect } from "next/navigation";
import { z } from "zod";
import { getContainer } from "@/config/container";
import { checkPassword, checkPasswordsMatch } from "@/domain/passwords";

export type SetPasswordState = { ok: boolean; message: string } | null;

export async function setPasswordAction(
  _prev: SetPasswordState,
  form: FormData,
): Promise<SetPasswordState> {
  const { auth, accounts, auditLog, clock } = getContainer();

  const staff = await auth.currentStaff();
  if (!staff) {
    return { ok: false, message: "This link has expired. Ask for a new one from the sign-in page." };
  }

  const parsed = z
    .object({
      password: z.string().max(400).default(""),
      passwordAgain: z.string().max(400).default(""),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "Please fill both boxes." };

  const match = checkPasswordsMatch(parsed.data.password, parsed.data.passwordAgain);
  if (!match.valid) return { ok: false, message: match.message };

  const strong = checkPassword(parsed.data.password, {
    email: staff.email ?? undefined,
    venueName: staff.venueName,
  });
  if (!strong.valid) return { ok: false, message: strong.message };

  const result = await accounts.setOwnPassword(parsed.data.password);
  if (!result.ok) return { ok: false, message: result.message };

  await auditLog.record({
    staffId: staff.id,
    action: "staff.password_set",
    targetType: "staff",
    targetId: staff.id,
    // That it happened and when. Never the password, nor any part of it (CLAUDE.md section 8).
    details: {},
    at: clock.now(),
  });

  redirect("/dashboard");
}

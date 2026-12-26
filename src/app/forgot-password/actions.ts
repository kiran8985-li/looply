"use server";

/**
 * Asking for a password reset link.
 *
 * Nothing here ever reveals whether an email has an account. The screen says the same sentence
 * whether a link went out or not, failures inside the provider are swallowed, and the rate limit
 * answers identically too — otherwise the difference between the answers becomes the way to
 * find out which of a venue's staff have accounts.
 */

import { z } from "zod";
import { getContainer } from "@/config/container";
import { env } from "@/config/env";
import { limitKey } from "@/domain/rate-limit";

export type ResetState = { sent: boolean; message?: string } | null;

export async function requestPasswordResetAction(
  _prev: ResetState,
  form: FormData,
): Promise<ResetState> {
  const parsed = z
    .object({ email: z.string().max(200).default("") })
    .safeParse(Object.fromEntries(form));
  // Even a malformed submission gets the same answer.
  if (!parsed.success) return { sent: true };

  const email = parsed.data.email.trim().toLowerCase();
  if (!email.includes("@")) return { sent: true };

  // Sending is capped, because the mailbox belongs to someone who did not ask for twenty of
  // these. The caller cannot tell the cap apart from a successful send.
  const limited = await getContainer().rateLimiter.check(
    limitKey("reset", email),
    3,
    15 * 60 * 1000,
  );
  if (!limited.allowed) return { sent: true };

  await getContainer().accounts.sendPasswordReset({
    email,
    redirectTo: new URL("/auth/callback?next=/set-password", env().APP_BASE_URL).toString(),
  });

  return { sent: true };
}

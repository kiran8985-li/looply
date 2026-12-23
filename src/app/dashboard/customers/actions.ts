"use server";

/**
 * Handing a reward over from the Customers screen, where staff look a customer up.
 *
 * Any signed-in staff member may do it — they are the one passing the coffee across the counter.
 * The rules, including the one that forbids it entirely for a betting or gambling tenant, live
 * in the domain and are checked again by the database.
 */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getContainer } from "@/config/container";
import { handOverReward } from "@/domain/services/hand-over-reward";

export type RewardState = { ok: boolean; message: string } | null;

export async function handOverRewardAction(
  _prev: RewardState,
  form: FormData,
): Promise<RewardState> {
  const staff = await getContainer().auth.currentStaff();
  if (!staff) redirect("/sign-in");

  const parsed = z.object({ cardId: z.string().uuid() }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "That card is no longer on screen." };

  const { cards, redemptions, auditLog, clock } = getContainer();
  const outcome = await handOverReward(
    { cards, redemptions, auditLog, clock },
    { cardId: parsed.data.cardId, staff },
  );

  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard");
  if (!outcome.ok) return { ok: false, message: outcome.message };
  return {
    ok: true,
    message: `${outcome.rewardLabel} given to ${outcome.customerName} (${outcome.cardCode}). Their card starts again.`,
  };
}

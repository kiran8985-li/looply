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
import { checkErasure } from "@/domain/erasure";
import { handOverReward } from "@/domain/services/hand-over-reward";
import { scopeOf } from "@/ports/auth";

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

/**
 * Erasing a customer, when they ask to be forgotten.
 *
 * Manager-only and confirmed twice: once by pressing Erase, and again by typing the card code,
 * because this cannot be undone and a mis-tap on a busy counter tablet should not be able to do
 * it. What survives and what does not is explained in src/domain/erasure.ts.
 */
export type EraseState = { ok: boolean; message: string } | null;

export async function eraseCustomerAction(
  _prev: EraseState,
  form: FormData,
): Promise<EraseState> {
  const c = getContainer();
  const staff = await c.auth.currentStaff();
  if (!staff) redirect("/sign-in");

  const parsed = z
    .object({ cardId: z.string().uuid(), confirmCode: z.string().max(40).default("") })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "That card is no longer on screen." };

  const card = await c.cards.findByCardId(scopeOf(staff), parsed.data.cardId);
  const check = checkErasure({
    role: staff.role,
    card: card ? { exists: true, erasedAt: card.customer.erasedAt } : null,
  });
  if (!check.ok) return { ok: false, message: check.message };

  // The typed code is the second confirmation. Compared after trimming and ignoring case,
  // because a manager reading it off the screen onto a tablet keyboard is not a password test.
  const typed = parsed.data.confirmCode.trim().toUpperCase();
  if (typed !== card!.card.publicCode.toUpperCase()) {
    return {
      ok: false,
      message: `Type ${card!.card.publicCode} exactly to confirm. Nothing has been erased.`,
    };
  }

  const outcome = await c.cards.eraseCustomer(scopeOf(staff), {
    cardId: parsed.data.cardId,
    staffId: staff.id,
    // A fresh token per card: one person can hold several at a venue, one per campaign.
    deadToken: () => c.newToken(),
    revokeWallets: c.wallets.filter((w) => w.isEnabled()).map((w) => w.kind),
    at: c.clock.now(),
  });

  if (!outcome.ok) {
    return {
      ok: false,
      message:
        outcome.code === "already_erased"
          ? "This customer has already been erased."
          : outcome.code === "shared_with_another_tenant"
            ? "This customer also holds a card at another business, so they cannot be erased from here. Report this: it should not be possible."
            : "That card is no longer here.",
    };
  }

  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message:
      outcome.cardsErased > 1
        ? `${outcome.cardCode} has been erased, along with their ${outcome.cardsErased - 1} earlier card${outcome.cardsErased === 2 ? "" : "s"} here. The stamps stay as an anonymous record.`
        : `${outcome.cardCode} has been erased. The stamps stay as an anonymous record.`,
  };
}

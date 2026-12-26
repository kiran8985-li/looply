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
import { campaignChanges, checkCampaignEdit } from "@/domain/services/edit-campaign";
import { checkNewCampaign } from "@/domain/services/next-campaign";
import { sectorAllowsRewards } from "@/domain/services/redeem-reward";
import { registerCustomer } from "@/domain/services/register-customer";
import { scopeOf, type StaffMember } from "@/ports/auth";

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
    outbox: c.outbox,
    clock: c.clock,
  };
}

export type ActionState =
  | {
      message: string;
      ok: boolean;
      /** Set when the manager must confirm that labels will be removed before it saves. */
      needsConfirmation?: boolean;
    }
  | null;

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
  // The development stand-in has no passwords, so one is not demanded here; the Supabase
  // adapter refuses an empty one itself.
  const parsed = z
    .object({ email: z.string().email(), password: z.string().default("") })
    .safeParse({ email: form.get("email"), password: form.get("password") ?? "" });
  if (!parsed.success) return { ok: false, message: "Enter your email address." };

  const result = await auth.signIn(parsed.data);
  if (!result.ok) return { ok: false, message: result.message };
  redirect("/dashboard");
}

export async function signOutAction(): Promise<void> {
  await getContainer().auth.signOut();
  redirect("/sign-in");
}

/**
 * Edit the campaign. Manager only, checked here on the server — the Campaign tab being hidden
 * from staff is presentation, not a control (CLAUDE.md section 8). Written to the audit log,
 * as rule 7 requires of every settings change.
 */
export async function saveCampaignAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  if (staff.role !== "manager") {
    return { ok: false, message: "Only a manager can change the campaign." };
  }

  const { campaigns, auditLog, clock } = getContainer();
  const found = await campaigns.currentForVenue(staff.venueSlug);
  if (!found) return { ok: false, message: "This venue has no campaign." };

  const parsed = z
    .object({
      name: z.string().max(120),
      startsAt: z.string().max(40),
      endsAt: z.string().max(40),
      stampCount: z.coerce.number().int(),
      rewardLabel: z.string().max(60).default(""),
      rewardExpiryDays: z.string().max(8).default(""),
    })
    .safeParse({
      name: form.get("name"),
      startsAt: form.get("startsAt"),
      endsAt: form.get("endsAt"),
      stampCount: form.get("stampCount"),
      rewardLabel: form.get("rewardLabel") ?? "",
      rewardExpiryDays: form.get("rewardExpiryDays") ?? "",
    });
  if (!parsed.success) return { ok: false, message: "Check the campaign details and try again." };

  const stampLabels = form.getAll("stampLabels").map((value) => String(value));
  const highestStampsHeld = await campaigns.highestStampsHeld(scopeOf(staff), found.campaign.id);
  const checked = checkCampaignEdit(
    {
      ...parsed.data,
      stampLabels,
      confirmDroppedLabels: form.get("confirmDroppedLabels") === "yes",
    },
    { highestStampsHeld },
  );
  if (!checked.ok) {
    return {
      ok: false,
      message: checked.message,
      ...("needsConfirmation" in checked ? { needsConfirmation: true } : {}),
    };
  }

  // A tenant that may not redeem cannot acquire a reward by posting the field.
  const rewardsAllowed = sectorAllowsRewards(found.organisation.sector);
  const rewardLabel = rewardsAllowed ? parsed.data.rewardLabel.trim() || null : null;
  const expiryRaw = parsed.data.rewardExpiryDays.trim();
  const rewardExpiryDays =
    rewardsAllowed && expiryRaw !== "" && Number.isInteger(Number(expiryRaw))
      ? Math.min(3650, Math.max(1, Number(expiryRaw)))
      : null;

  const changes = campaignChanges(found.campaign, checked.edit);
  const rewardChanged =
    (found.campaign.rewardLabel ?? null) !== rewardLabel ||
    found.campaign.rewardExpiryDays !== rewardExpiryDays;
  if (Object.keys(changes).length === 0 && !rewardChanged) {
    return { ok: true, message: "Nothing changed." };
  }
  if (rewardChanged) changes.reward = { label: rewardLabel, expiryDays: rewardExpiryDays };

  await campaigns.update(scopeOf(staff), {
    campaignId: found.campaign.id,
    ...checked.edit,
    rewardLabel,
    rewardExpiryDays,
  });
  await auditLog.record({
    staffId: staff.id,
    action: "campaign.update",
    targetType: "campaign",
    targetId: found.campaign.id,
    details: changes,
    at: clock.now(),
  });

  revalidatePath("/dashboard/campaign");
  revalidatePath("/dashboard");
  return { ok: true, message: "Campaign saved. Saved passes update on their next stamp." };
}

/**
 * Registering a customer at the counter.
 *
 * The staff member types the name and number, but the CUSTOMER taps agree, on this tablet, in
 * front of them. That distinction is the whole point: a staff member asserting that somebody
 * agreed is not that person agreeing, and if it is ever questioned it is the only thing that
 * matters. So the agreement is recorded as taken on the venue tablet, with the staff member who
 * was serving named beside it.
 */
export type RegisterState = {
  ok: boolean;
  message: string;
  field?: "fullName" | "mobile" | "consent";
  /** Set when a card now exists: what the screen shows the customer. */
  card?: { token: string; publicCode: string; name: string; existing: boolean };
};

export async function registerCustomerAction(
  _previous: RegisterState,
  form: FormData,
): Promise<RegisterState> {
  const staff = await requireStaff();
  const c = getContainer();

  const parsed = z
    .object({
      fullName: z.string().max(200).default(""),
      mobile: z.string().max(40).default(""),
      consent: z.string().optional(),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "Please check the form and try again." };

  const outcome = await registerCustomer(
    { campaigns: c.campaigns, registrations: c.registrations, clock: c.clock, newToken: c.newToken },
    {
      venueSlug: staff.venueSlug,
      fields: {
        fullName: parsed.data.fullName,
        mobile: parsed.data.mobile,
        consent: parsed.data.consent === "yes",
      },
      consentTaking: { method: "venue_tablet", staffId: staff.id },
    },
  );

  if (!outcome.ok) return { ok: false, message: outcome.message, field: outcome.field };

  await c.auditLog.record({
    staffId: staff.id,
    action: "customer_registered_at_counter",
    targetType: "card",
    targetId: outcome.publicCode,
    // The name is already on the card; the number is not repeated here (CLAUDE.md section 8).
    details: { existing: outcome.existing, consentMethod: "venue_tablet" },
    at: c.clock.now(),
  });

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/customers");
  return {
    ok: true,
    message: outcome.existing
      ? "They already had a card here — this is it."
      : "Card created. Ask them to scan the code.",
    card: {
      token: outcome.token,
      publicCode: outcome.publicCode,
      name: parsed.data.fullName.trim().replace(/\s+/g, " "),
      existing: outcome.existing,
    },
  };
}


/**
 * Starting the next card.
 *
 * Until this existed, a venue's card had an end date and no successor: when it finished, every
 * customer saw "this card has finished" for ever and nobody could run another.
 */
export type NewCampaignState = { ok: boolean; message: string; field?: string } | null;

export async function startNextCampaignAction(
  _prev: NewCampaignState,
  form: FormData,
): Promise<NewCampaignState> {
  const { auth, campaigns, tenants, auditLog, clock } = getContainer();
  const staff = await auth.currentStaff();
  if (!staff) redirect("/sign-in");
  if (staff.role !== "manager") {
    return { ok: false, message: "Only a manager can start a new card." };
  }
  const scope = scopeOf(staff);

  const parsed = z
    .object({
      name: z.string().max(200).default(""),
      startsAt: z.string().max(40).default(""),
      endsAt: z.string().max(40).default(""),
      stampCount: z.coerce.number().int().default(6),
      rewardLabel: z.string().max(200).default(""),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "Check the form and try again." };

  const [existing, branding] = await Promise.all([
    campaigns.allForVenue(scope, staff.venueId),
    tenants.branding(scope, staff.venueId),
  ]);
  if (!branding) return { ok: false, message: "That venue is no longer here." };

  const checked = checkNewCampaign(parsed.data, {
    existing,
    now: clock.now(),
    // Read from the database, never the form: whether a reward may exist at all is not a
    // decision the browser gets to make.
    sectorAllowsRewards: sectorAllowsRewards(branding.sector),
  });
  if (!checked.ok) return { ok: false, field: checked.field, message: checked.message };

  const created = await campaigns.createForVenue(scope, staff.venueId, checked.value);
  if (!created.ok) return { ok: false, message: "That venue is no longer here." };

  await auditLog.record({
    staffId: staff.id,
    action: "campaign.start",
    targetType: "venue",
    targetId: staff.venueId,
    details: {
      name: checked.value.name,
      stampCount: checked.value.stampCount,
      startsAt: checked.value.startsAt.toISOString(),
      endsAt: checked.value.endsAt.toISOString(),
    },
    at: clock.now(),
  });

  revalidatePath("/", "layout");
  return {
    ok: true,
    message: `“${checked.value.name}” is set up. Edit its stamp labels below once it starts.`,
  };
}

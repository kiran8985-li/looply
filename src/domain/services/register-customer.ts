/**
 * Registration service: the rules of signing a customer up, with the database and the Wallets
 * behind ports. No framework or vendor imports (CLAUDE.md section 4).
 */

import { campaignPhase } from "../campaign";
import {
  checkRegistration,
  consentStaffId,
  registrationVisitPlan,
  type ConsentTaking,
  type RegistrationFields,
} from "../registration";
import type { Clock } from "@/ports/clock";
import type { CampaignRepository, RegistrationStore } from "@/ports/repositories";

export type RegisterOutcome =
  | { ok: true; token: string; publicCode: string; existing: boolean }
  | {
      ok: false;
      code: "unknown_venue" | "campaign_not_started" | "campaign_ended" | "invalid_field";
      field?: "fullName" | "mobile" | "consent";
      message: string;
    };

export type RegisterDeps = {
  campaigns: CampaignRepository;
  registrations: RegistrationStore;
  clock: Clock;
  newToken: () => string;
};

export async function registerCustomer(
  deps: RegisterDeps,
  input: {
    venueSlug: string;
    fields: RegistrationFields;
    /** Defaults to the customer on their own phone, which is how the public page registers. */
    consentTaking?: ConsentTaking;
  },
): Promise<RegisterOutcome> {
  const checked = checkRegistration(input.fields);
  if (!checked.valid) {
    return { ok: false, code: "invalid_field", field: checked.field, message: checked.message };
  }

  const found = await deps.campaigns.currentForVenue(input.venueSlug);
  if (!found) {
    return { ok: false, code: "unknown_venue", message: "We could not find this venue's card." };
  }

  const now = deps.clock.now();
  const phase = campaignPhase(found.campaign, now);
  if (phase === "before") {
    return { ok: false, code: "campaign_not_started", message: "The card is not open for sign-ups yet." };
  }
  if (phase === "ended") {
    return { ok: false, code: "campaign_ended", message: "This card has finished. Ask staff about the next one." };
  }

  const taking: ConsentTaking = input.consentTaking ?? { method: "self" };
  const result = await deps.registrations.register({
    campaignId: found.campaign.id,
    venueSlug: found.venue.slug,
    fullName: checked.fullName,
    mobile: checked.mobile,
    consentAt: now,
    consentMethod: taking.method,
    registeredByStaffId: consentStaffId(taking),
    token: deps.newToken(),
    firstVisitSource: registrationVisitPlan()?.source ?? null,
  });

  return { ok: true, token: result.token, publicCode: result.publicCode, existing: result.existing };
}

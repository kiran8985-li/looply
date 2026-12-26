/**
 * Check-in endpoint. Creates a *pending* visit for the card this phone holds; a staff member
 * decides whether it becomes a stamp (rule 1).
 */

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getContainer } from "@/config/container";
import { campaignPhase } from "@/domain/campaign";
import { evaluateApproval } from "@/domain/stamp-rules";
import { limitKey } from "@/domain/rate-limit";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const venue = z
    .string()
    .min(1)
    .max(60)
    .safeParse(request.nextUrl.searchParams.get("venue") ?? "");
  if (!venue.success) return NextResponse.json({ error: "Unknown venue." }, { status: 400 });

  const token = request.cookies.get("looply_card")?.value;
  const checkIn = (message?: string) => {
    const url = new URL(`/checkin/${encodeURIComponent(venue.data)}`, request.nextUrl.origin);
    if (message) url.searchParams.set("error", message);
    return NextResponse.redirect(url, { status: 303 });
  };
  if (!token) return checkIn();

  const { cards, visits, clock } = getContainer();
  const view = await cards.findByToken(token);
  if (!view || view.venue.slug !== venue.data) return checkIn();

  const now = clock.now();
  if (campaignPhase(view.campaign, now) !== "running") {
    return NextResponse.redirect(new URL(`/card/${token}`, request.nextUrl.origin), { status: 303 });
  }

  // Limit per card, so holding a phone against the tag cannot fill the dashboard with requests.
  const limited = await getContainer().rateLimiter.check(
    limitKey("checkin", view.card.id),
    5,
    5 * 60 * 1000,
  );
  if (!limited.allowed) {
    return checkIn("Your check-in is already with staff. Please show this screen at the counter.");
  }

  // Already waiting, or the rules refuse it: send them to the card, which explains the state.
  const alreadyPending = view.visits.some((visit) => visit.status === "pending");
  const outcome = evaluateApproval({
    card: view.card,
    campaign: view.campaign,
    visit: { status: "pending", requestedAt: now },
    approvedDates: view.approvedDates,
    timeZone: view.venue.timeZone,
    now,
  });

  if (!alreadyPending && outcome.allowed) {
    await visits.createPending({ cardId: view.card.id, source: "nfc", requestedAt: now });
  }

  const url = new URL(`/card/${token}`, request.nextUrl.origin);
  if (!outcome.allowed && !alreadyPending) url.searchParams.set("notice", outcome.message);
  return NextResponse.redirect(url, { status: 303 });
}

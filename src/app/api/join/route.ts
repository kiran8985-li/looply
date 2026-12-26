/**
 * Registration endpoint. Thin by design: rate limit, validate, call the domain service, redirect.
 * The form posts here directly, so it works with no JavaScript on the customer's phone.
 */

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getContainer } from "@/config/container";
import { env } from "@/config/env";
import { registerCustomer } from "@/domain/services/register-customer";
import { limitKey } from "@/domain/rate-limit";

export const runtime = "nodejs";

const formSchema = z.object({
  venue: z.string().min(1).max(60),
  fullName: z.string().max(200).default(""),
  mobile: z.string().max(40).default(""),
  consent: z.string().optional(),
});

function back(request: NextRequest, venue: string, message: string, field?: string) {
  const url = new URL(`/join/${encodeURIComponent(venue)}`, request.nextUrl.origin);
  url.searchParams.set("error", message);
  if (field) url.searchParams.set("field", field);
  return NextResponse.redirect(url, { status: 303 });
}

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const parsed = formSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const { venue, fullName, mobile, consent } = parsed.data;

  // Limit per venue and source address. Kept generous on purpose: customers on the venue's
  // wifi share one address, and the real protection against a copied tag is staff approval,
  // not this. It only blunts a script hammering the endpoint.
  const who = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const limited = await getContainer().rateLimiter.check(
    limitKey("join", venue, who),
    env().JOIN_RATE_LIMIT_PER_10_MIN,
    10 * 60 * 1000,
  );
  if (!limited.allowed) {
    return back(request, venue, "Too many attempts. Please ask a member of staff.");
  }

  const { campaigns, registrations, clock, newToken } = getContainer();
  const outcome = await registerCustomer(
    { campaigns, registrations, clock, newToken },
    { venueSlug: venue, fields: { fullName, mobile, consent: consent === "yes" } },
  );

  if (!outcome.ok) {
    if (outcome.code === "unknown_venue") {
      return NextResponse.json({ error: outcome.message }, { status: 404 });
    }
    return back(request, venue, outcome.message, outcome.field);
  }

  // The token identifies the card from here on. Never logged.
  const url = new URL(`/card/${outcome.token}`, request.nextUrl.origin);
  if (outcome.existing) url.searchParams.set("welcomeBack", "1");
  const response = NextResponse.redirect(url, { status: 303 });

  // Lets the check-in tag recognise this phone on a return visit (Day 2).
  response.cookies.set("looply_card", outcome.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 60,
  });
  return response;
}

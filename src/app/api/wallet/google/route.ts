/**
 * "Add to Google Wallet": creates or refreshes the pass object, then sends the customer to
 * Google's save link.
 *
 * It is a redirect rather than a link rendered into the page, so the signed JWT is built when
 * the customer actually taps the button and never sits in the page's HTML.
 */

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getContainer } from "@/config/container";
import { isGoogleWalletEnabled } from "@/config/features";
import { limitKey } from "@/domain/rate-limit";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (!isGoogleWalletEnabled()) {
    return NextResponse.json({ error: "Google Wallet is not switched on." }, { status: 404 });
  }

  const token = z
    .string()
    .min(10)
    .max(120)
    .safeParse(request.nextUrl.searchParams.get("token") ?? "");
  if (!token.success) return NextResponse.json({ error: "Unknown card." }, { status: 400 });

  const { cards, wallets } = getContainer();
  const view = await cards.findByToken(token.data);
  if (!view) return NextResponse.json({ error: "Unknown card." }, { status: 404 });

  // Creating the pass calls Google, so do not let a held-down button hammer it.
  const limited = await getContainer().rateLimiter.check(
    limitKey("wallet.google", view.card.id),
    10,
    60 * 1000,
  );
  if (!limited.allowed) {
    return NextResponse.redirect(new URL(`/card/${token.data}`, request.nextUrl.origin), {
      status: 303,
    });
  }

  const google = wallets.find((wallet) => wallet.kind === "google");
  if (!google?.isEnabled()) {
    return NextResponse.json({ error: "Google Wallet is not switched on." }, { status: 404 });
  }

  try {
    const url = await google.addToWalletUrl({
      brand: {
        organisationName: view.organisation.name,
        disclaimer: view.organisation.disclaimer,
        brandInk: view.organisation.brandInk,
        logoUri: view.organisation.logoUri,
      },
      card: view.card,
      cardToken: view.cardToken,
      campaign: view.campaign,
      customerName: view.customer.fullName,
      venueName: view.venue.name,
      venueCountryCode: view.venue.countryCode,
      approvedDates: view.approvedDates,
    });
    if (!url) throw new Error("No save link.");
    return NextResponse.redirect(url, { status: 303 });
  } catch (error) {
    console.error(`[looply] Google Wallet save link failed for card ${view.card.id}`, error);
    const back = new URL(`/card/${token.data}`, request.nextUrl.origin);
    back.searchParams.set(
      "notice",
      "Google Wallet could not add the card just now. Your stamps are safe on this page.",
    );
    return NextResponse.redirect(back, { status: 303 });
  }
}

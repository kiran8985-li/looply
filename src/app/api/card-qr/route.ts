/**
 * The QR code a customer scans at the counter, as an SVG image.
 *
 * Staff-only: a signed-in staff member of the card's own tenant, and nobody else. The token is
 * the card's authorisation, so handing one out to any caller would hand out the card.
 *
 * Returned as an image rather than written into the dashboard's HTML so the address is not in
 * the page source, where it could be read over the counter or left in a saved page.
 */

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { qrSvg } from "@/adapters/qr/qr-svg";
import { getContainer } from "@/config/container";
import { env } from "@/config/env";
import { scopeOf } from "@/ports/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const c = getContainer();
  const staff = await c.auth.currentStaff();
  if (!staff) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const parsed = z
    .object({ token: z.string().min(10).max(200) })
    .safeParse({ token: request.nextUrl.searchParams.get("token") ?? "" });
  if (!parsed.success) return NextResponse.json({ error: "No card named." }, { status: 400 });

  // The token alone would be enough to render a code, which is exactly why it is not enough to
  // be allowed one: the card must belong to this staff member's tenant.
  const card = await c.cards.findByTokenInTenant(scopeOf(staff), parsed.data.token);
  if (!card) return NextResponse.json({ error: "No such card here." }, { status: 404 });

  const svg = await qrSvg(new URL(`/card/${parsed.data.token}`, env().APP_BASE_URL).toString());

  return new NextResponse(svg, {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      // Never stored by a shared cache: it is one customer's card address.
      "cache-control": "private, no-store",
    },
  });
}

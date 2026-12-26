/**
 * The QR code of a one-time password-setup link, as an SVG image.
 *
 * Manager-only, and nothing else: the link in the query IS a credential for the length of its
 * life, so this endpoint must never be a way for anyone else to have one rendered.
 *
 * It only draws what it is given — the link was made moments ago by this manager's own action
 * and is not stored anywhere — so the guard here is the role, not the contents. The link is
 * checked to be an address on the project's own Supabase or this app, so that the endpoint
 * cannot be turned into a QR generator for somebody else's URL.
 */

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { qrSvg } from "@/adapters/qr/qr-svg";
import { getContainer } from "@/config/container";
import { env } from "@/config/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const staff = await getContainer().auth.currentStaff();
  if (!staff) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (staff.role !== "manager") {
    return NextResponse.json({ error: "Managers only." }, { status: 403 });
  }

  const parsed = z
    .object({ link: z.string().url().max(2000) })
    .safeParse({ link: request.nextUrl.searchParams.get("link") ?? "" });
  if (!parsed.success) return NextResponse.json({ error: "No link given." }, { status: 400 });

  const allowed = [env().NEXT_PUBLIC_SUPABASE_URL, env().APP_BASE_URL]
    .filter((value): value is string => Boolean(value))
    .map((value) => new URL(value).origin);
  if (!allowed.includes(new URL(parsed.data.link).origin)) {
    return NextResponse.json({ error: "That is not one of our links." }, { status: 400 });
  }

  return new NextResponse(await qrSvg(parsed.data.link, { size: 220 }), {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      // Never cached anywhere: it is a credential.
      "cache-control": "private, no-store",
    },
  });
}

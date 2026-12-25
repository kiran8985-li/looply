/**
 * Where an emailed link lands: an invite, or a password reset.
 *
 * Supabase sends the person to this address with a one-time code. It is exchanged for a session
 * here — in a route handler, because that is the only place cookies can actually be written —
 * and then they are sent on to set a password.
 *
 * `next` decides where they go afterwards, and is deliberately restricted to a path inside this
 * site. Taking it as given would turn an email we send into an open redirect: a link that looks
 * like the venue's own dashboard and lands on someone else's page.
 */

import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/config/env";
import { isPasswordSignInConfigured } from "@/config/features";
import { safeNext } from "@/domain/safe-redirect";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const base = env().APP_BASE_URL;
  const next = safeNext(request.nextUrl.searchParams.get("next"));

  if (!isPasswordSignInConfigured()) {
    return NextResponse.redirect(new URL("/sign-in?problem=off", base));
  }

  const code = request.nextUrl.searchParams.get("code");
  if (!code) {
    // Supabase reports a refused or expired link this way rather than by sending a code.
    return NextResponse.redirect(new URL("/sign-in?problem=link", base));
  }

  const { createServerClient } = await import("@supabase/ssr");
  const { cookies } = await import("next/headers");
  const jar = await cookies();
  const client = createServerClient(
    env().NEXT_PUBLIC_SUPABASE_URL!,
    env().NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => jar.getAll(),
        setAll: (toSet) => {
          for (const { name, value, options } of toSet) jar.set(name, value, options);
        },
      },
    },
  );

  const { error } = await client.auth.exchangeCodeForSession(code);
  if (error) {
    // Expired, already used, or meant for a different browser. All say the same thing: ask for
    // a fresh link, rather than hinting at which of those it was.
    return NextResponse.redirect(new URL("/sign-in?problem=link", base));
  }

  return NextResponse.redirect(new URL(next, base));
}

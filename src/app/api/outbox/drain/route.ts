/**
 * Drains the outbox when a scheduler calls it.
 *
 * Guarded by CRON_SECRET, compared in constant time. Without that variable set the route is off
 * rather than open: an unauthenticated endpoint that does work on demand is a way to make the
 * app busy from outside.
 */

import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getContainer } from "@/config/container";
import { env } from "@/config/env";
import { drainOutbox } from "@/domain/services/wallet-push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function presented(request: NextRequest): string {
  const header = request.headers.get("authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice(7) : "";
}

function matches(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  // timingSafeEqual throws on a length mismatch, which would itself leak the length.
  return a.length === b.length && timingSafeEqual(a, b);
}

async function drain(request: NextRequest) {
  const secret = env().CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "The drain endpoint is not configured." }, { status: 404 });
  }
  if (!matches(presented(request), secret)) {
    return NextResponse.json({ error: "Not authorised." }, { status: 401 });
  }

  const c = getContainer();
  const result = await drainOutbox(
    { cards: c.cards, wallets: c.wallets, outbox: c.outbox, clock: c.clock },
    200,
  );
  const counts = await c.outbox.counts(c.clock.now());
  // Housekeeping on the same schedule: expired rate-limit windows are dead weight, and
  // nothing else would ever remove them.
  const sweptRateLimits = await c.rateLimiter.sweep();
  return NextResponse.json({ ...result, waiting: counts, sweptRateLimits });
}

/** Vercel's scheduler calls with GET, sending CRON_SECRET as a bearer token. */
export async function GET(request: NextRequest) {
  return drain(request);
}

/** Anything else — a person with curl, another scheduler — uses POST. */
export async function POST(request: NextRequest) {
  return drain(request);
}

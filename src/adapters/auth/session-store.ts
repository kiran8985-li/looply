/**
 * Dashboard sessions: an opaque random cookie value, stored as a SHA-256 hash.
 *
 * The cookie value itself never reaches the database or a log, so a leaked database backup does
 * not hand anyone a working session.
 */

import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/adapters/db/prisma/client";

export const SESSION_COOKIE = "looply_staff";
const SESSION_DAYS = 7;

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(staffId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await prisma.staffSession.create({
    data: { staffId, tokenHash: hashSessionToken(token), expiresAt },
  });
  return { token, expiresAt };
}

export async function staffIdForSession(token: string): Promise<string | null> {
  const session = await prisma.staffSession.findUnique({
    where: { tokenHash: hashSessionToken(token) },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.staffSession.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }
  return session.staffId;
}

export async function destroySession(token: string): Promise<void> {
  await prisma.staffSession
    .deleteMany({ where: { tokenHash: hashSessionToken(token) } })
    .catch(() => undefined);
}

/** Housekeeping, called on sign-in so expired rows do not pile up. */
export async function pruneExpiredSessions(): Promise<void> {
  await prisma.staffSession
    .deleteMany({ where: { expiresAt: { lte: new Date() } } })
    .catch(() => undefined);
}

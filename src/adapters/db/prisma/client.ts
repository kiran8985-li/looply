/**
 * The Prisma client. Prisma 7 connects through a driver adapter, so the connection URL is read
 * here rather than in the schema. Nothing outside src/adapters/db/prisma may import this.
 *
 * The client is created on first use, not on import, so the app still builds and its pages still
 * compile with no DATABASE_URL set (CLAUDE.md section 3).
 */

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/config/env";

declare global {
  var looplyPrisma: PrismaClient | undefined;
}

function create(): PrismaClient {
  const url = env().DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env.local and fill in the Supabase values.",
    );
  }
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }),
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

/** One client per process; Next.js reloads modules in development. */
export function getPrisma(): PrismaClient {
  if (!globalThis.looplyPrisma) globalThis.looplyPrisma = create();
  return globalThis.looplyPrisma;
}

/**
 * A lazy stand-in for the client, so the repositories can read `prisma.card…` without any of
 * them connecting at import time.
 */
export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, property, receiver) {
    return Reflect.get(getPrisma(), property, receiver);
  },
});

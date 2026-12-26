/**
 * Rate limiting in PostgreSQL, so every instance counts against the same window.
 *
 * The whole thing is one statement. `INSERT … ON CONFLICT DO UPDATE` takes a row lock, so two
 * requests arriving together are serialised by the database and both see a true count. A read
 * followed by a write would let them both read 4, both write 5, and both be allowed — which is
 * exactly the burst a limit exists to stop.
 */

import { prisma } from "@/adapters/db/prisma/client";
import { decide, type RateLimitResult } from "@/domain/rate-limit";
import type { RateLimiter } from "@/ports/rate-limiter";

type Row = { count: number; reset_at: Date };

export class PrismaRateLimiter implements RateLimiter {
  async check(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const now = new Date();
    const resetAt = new Date(now.getTime() + windowMs);

    try {
      // `now()` inside the statement, not the value from this process: whether a window has
      // expired is the database's judgement, so a host with a drifted clock cannot reopen one.
      const rows = await prisma.$queryRaw<Row[]>`
        INSERT INTO rate_limit_windows ("key", "count", "reset_at")
        VALUES (${key}, 1, ${resetAt})
        ON CONFLICT ("key") DO UPDATE SET
          "count" = CASE
            WHEN rate_limit_windows."reset_at" <= now() THEN 1
            ELSE rate_limit_windows."count" + 1
          END,
          "reset_at" = CASE
            WHEN rate_limit_windows."reset_at" <= now() THEN EXCLUDED."reset_at"
            ELSE rate_limit_windows."reset_at"
          END
        RETURNING "count", "reset_at"
      `;

      const row = rows[0];
      if (!row) return { allowed: true, retryAfterSeconds: 0 };
      return decide({ count: row.count, resetAt: row.reset_at }, limit, now);
    } catch {
      /**
       * The store is unreachable. Allowed through on purpose.
       *
       * Every endpoint behind this limit needs the same database to do its actual work — a
       * registration writes a customer, a check-in writes a visit — so a failure here does not
       * open a door that the next line would not close anyway. Refusing instead would mean one
       * slow query takes the venue's counter down.
       */
      return { allowed: true, retryAfterSeconds: 0 };
    }
  }

  async sweep(): Promise<number> {
    const { count } = await prisma.rateLimitWindow.deleteMany({
      where: { resetAt: { lte: new Date() } },
    });
    return count;
  }
}

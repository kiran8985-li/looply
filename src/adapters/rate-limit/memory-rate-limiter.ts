/**
 * Rate limiting in this process.
 *
 * For local development and tests, where there is one process and no shared store worth the
 * round trip. NOT for a serverless deployment: each instance counts separately there, so a
 * burst spread across instances passes every one of them. The container only chooses this when
 * no database is configured.
 */

import { decide, type RateLimitResult } from "@/domain/rate-limit";
import type { RateLimiter } from "@/ports/rate-limiter";

type Window = { count: number; resetAt: Date };

export class MemoryRateLimiter implements RateLimiter {
  private readonly windows = new Map<string, Window>();

  constructor(private readonly clock: () => Date = () => new Date()) {}

  async check(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const now = this.clock();
    const existing = this.windows.get(key);

    if (!existing || existing.resetAt.getTime() <= now.getTime()) {
      const fresh = { count: 1, resetAt: new Date(now.getTime() + windowMs) };
      this.windows.set(key, fresh);
      return decide(fresh, limit, now);
    }

    existing.count += 1;
    return decide(existing, limit, now);
  }

  async sweep(): Promise<number> {
    const now = this.clock().getTime();
    let removed = 0;
    for (const [key, window] of this.windows) {
      if (window.resetAt.getTime() <= now) {
        this.windows.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  /** Tests only: forget every window. */
  clear(): void {
    this.windows.clear();
  }
}

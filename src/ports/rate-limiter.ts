/**
 * Counting requests against a limit.
 *
 * A port because the store has to be SHARED to mean anything. The first implementation held
 * counts in the process, which on a serverless host means each instance counts separately and a
 * burst spread across instances passes every one of them.
 */

import type { RateLimitResult } from "@/domain/rate-limit";

export interface RateLimiter {
  /**
   * Count this request and say whether it is allowed.
   *
   * One call, not a read and then a write: two steps race, and the race is the attack.
   */
  check(key: string, limit: number, windowMs: number): Promise<RateLimitResult>;
  /** Remove windows that have expired. Housekeeping, called from the drain. */
  sweep(): Promise<number>;
}

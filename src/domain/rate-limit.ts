/**
 * Deciding whether a request is over its limit.
 *
 * Pure, and separate from the counting, because the two have different failure modes. Counting
 * is a shared store that can be slow or unreachable; this is arithmetic that cannot.
 */

export type RateLimitResult = {
  allowed: boolean;
  /** How long until the window resets. Zero when allowed. */
  retryAfterSeconds: number;
};

export const ALLOWED: RateLimitResult = { allowed: true, retryAfterSeconds: 0 };

/**
 * A window's state, as the store reports it after counting this request.
 *
 * `count` INCLUDES the request being decided, so the first request in a window arrives here as
 * 1. A limit of 5 therefore allows five and refuses the sixth.
 */
export function decide(
  state: { count: number; resetAt: Date },
  limit: number,
  now: Date,
): RateLimitResult {
  if (state.count <= limit) return ALLOWED;
  const seconds = Math.ceil((state.resetAt.getTime() - now.getTime()) / 1000);
  // Never zero and never negative: a client told to retry in 0 seconds retries immediately,
  // and a clock that has drifted past the reset should not produce a nonsense header.
  return { allowed: false, retryAfterSeconds: Math.max(1, seconds) };
}

/**
 * The key a limit counts against.
 *
 * Built here rather than at each call site so that two endpoints cannot accidentally share a
 * bucket, and so the shape is one thing to look at when wondering what is being limited.
 */
export function limitKey(scope: string, ...parts: string[]): string {
  return [scope, ...parts.map((part) => part.trim().toLowerCase())].join(":");
}

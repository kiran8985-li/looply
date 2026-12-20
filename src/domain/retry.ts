/**
 * Retry with a short backoff. The pause is injected, so tests never wait on a real timer.
 */

export type Sleep = (ms: number) => Promise<void>;

export const realSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Pauses before the 2nd and 3rd try: three tries in about a second, short enough for a tablet tap. */
export const DEFAULT_BACKOFF_MS: readonly number[] = [250, 750];

/**
 * Run `task`, and on failure try again after each delay in `delaysMs` (so it runs at most
 * `delaysMs.length + 1` times). Rethrows the last error if every try fails.
 */
export async function withRetry<T>(
  task: (attempt: number) => Promise<T>,
  options: { delaysMs?: readonly number[]; sleep?: Sleep } = {},
): Promise<T> {
  const delays = options.delaysMs ?? DEFAULT_BACKOFF_MS;
  const sleep = options.sleep ?? realSleep;
  let lastError: unknown;
  for (let attempt = 1; attempt <= delays.length + 1; attempt++) {
    try {
      return await task(attempt);
    } catch (error) {
      lastError = error;
      if (attempt <= delays.length) await sleep(delays[attempt - 1] ?? 0);
    }
  }
  throw lastError;
}

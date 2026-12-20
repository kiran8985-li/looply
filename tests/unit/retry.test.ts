import { describe, expect, it, vi } from "vitest";
import { withRetry } from "@/domain/retry";

describe("withRetry", () => {
  it("returns at once on success, without sleeping", async () => {
    const sleep = vi.fn(async () => undefined);
    await expect(withRetry(async () => "ok", { sleep })).resolves.toBe("ok");
    expect(sleep).not.toHaveBeenCalled();
  });

  it("backs off by the given delays, then succeeds", async () => {
    const sleep = vi.fn(async () => undefined);
    let n = 0;
    const result = await withRetry(
      async () => {
        if (++n < 3) throw new Error("x");
        return n;
      },
      { delaysMs: [10, 20], sleep },
    );
    expect(result).toBe(3);
    expect(sleep.mock.calls).toEqual([[10], [20]]);
  });

  it("rethrows the last error after the final try", async () => {
    const sleep = vi.fn(async () => undefined);
    let n = 0;
    await expect(
      withRetry(async () => { throw new Error(`fail ${++n}`); }, { delaysMs: [1, 1, 1], sleep }),
    ).rejects.toThrow("fail 4");
    expect(sleep).toHaveBeenCalledTimes(3);
  });

  it("tries once when there are no delays", async () => {
    let n = 0;
    await expect(withRetry(async () => { n++; throw new Error("x"); }, { delaysMs: [] })).rejects.toThrow();
    expect(n).toBe(1);
  });
});

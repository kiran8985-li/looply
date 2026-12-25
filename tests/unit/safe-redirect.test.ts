import { describe, expect, it } from "vitest";
import { DEFAULT_NEXT, safeNext } from "@/domain/safe-redirect";

describe("safeNext", () => {
  it("keeps an ordinary path", () => {
    expect(safeNext("/set-password")).toBe("/set-password");
  });

  it("keeps a path with a query", () => {
    expect(safeNext("/dashboard?welcome=1")).toBe("/dashboard?welcome=1");
  });

  it("falls back when nothing was given", () => {
    expect(safeNext(null)).toBe(DEFAULT_NEXT);
    expect(safeNext("")).toBe(DEFAULT_NEXT);
    expect(safeNext(undefined)).toBe(DEFAULT_NEXT);
  });

  it("refuses an absolute URL", () => {
    expect(safeNext("https://evil.example/steal")).toBe(DEFAULT_NEXT);
  });

  it("refuses a protocol-relative URL, which looks like a path and is not", () => {
    // The one that catches people out: it starts with a slash and leaves the site.
    expect(safeNext("//evil.example/steal")).toBe(DEFAULT_NEXT);
  });

  it("refuses a backslash variant", () => {
    expect(safeNext("/\\evil.example")).toBe(DEFAULT_NEXT);
    expect(safeNext("/dashboard\\@evil.example")).toBe(DEFAULT_NEXT);
  });

  it("refuses anything with a newline or a control character", () => {
    expect(safeNext("/dashboard\nLocation: https://evil.example")).toBe(DEFAULT_NEXT);
    expect(safeNext("/dash\u0000board")).toBe(DEFAULT_NEXT);
  });

  it("refuses a scheme without slashes", () => {
    expect(safeNext("javascript:alert(1)")).toBe(DEFAULT_NEXT);
    expect(safeNext("mailto:someone@example.invalid")).toBe(DEFAULT_NEXT);
  });
});

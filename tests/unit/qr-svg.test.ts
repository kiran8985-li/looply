import { describe, expect, it } from "vitest";
import { qrSvg } from "@/adapters/qr/qr-svg";

describe("qrSvg", () => {
  it("returns an SVG that carries the address", async () => {
    const svg = await qrSvg("https://example.invalid/card/abc123");
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain("viewBox");
  });

  it("encodes different addresses differently", async () => {
    const [a, b] = await Promise.all([
      qrSvg("https://example.invalid/card/aaa"),
      qrSvg("https://example.invalid/card/bbb"),
    ]);
    expect(a).not.toBe(b);
  });

  it("takes a size", async () => {
    expect(await qrSvg("x", { size: 120 })).toContain('width="120"');
  });

  it("copes with a long address", async () => {
    const svg = await qrSvg(`https://example.invalid/card/${"a".repeat(200)}`);
    expect(svg.startsWith("<svg")).toBe(true);
  });
});

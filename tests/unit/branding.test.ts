import { describe, expect, it } from "vitest";
import {
  AA_CONTRAST,
  DEFAULT_BRAND,
  ON_DARK,
  ON_LIGHT,
  MANDATORY_GAMBLING_DISCLAIMER,
  checkBranding,
  checkLogoUri,
  contrastWarning,
  meetsContrast,
  brandOf,
  brandStyle,
  contrastRatio,
  normaliseHex,
  readableOn,
} from "@/domain/branding";

describe("normaliseHex", () => {
  it("accepts a six-digit hex and lowercases it", () => {
    expect(normaliseHex("#1C2A4A")).toBe("#1c2a4a");
  });

  it("trims surrounding space", () => {
    expect(normaliseHex("  #f5b000 ")).toBe("#f5b000");
  });

  it("refuses shorthand rather than expanding it", () => {
    // Nothing is normalised here on purpose: the value is bound for a style attribute.
    expect(normaliseHex("#abc")).toBeNull();
  });

  it("refuses a named colour", () => {
    expect(normaliseHex("rebeccapurple")).toBeNull();
  });

  it("refuses anything with a function or a semicolon in it", () => {
    expect(normaliseHex("url(https://evil.example)")).toBeNull();
    expect(normaliseHex("#1c2a4a; background: url(x)")).toBeNull();
    expect(normaliseHex("expression(alert(1))")).toBeNull();
  });

  it("refuses the empty, the missing and the wrong type", () => {
    expect(normaliseHex("")).toBeNull();
    expect(normaliseHex(null)).toBeNull();
    expect(normaliseHex(undefined)).toBeNull();
    expect(normaliseHex(123 as never)).toBeNull();
  });
});

describe("brandOf", () => {
  it("takes the tenant's colours", () => {
    expect(brandOf({ brandInk: "#101820", brandAccent: "#ffd166" })).toEqual({
      ink: "#101820",
      accent: "#ffd166",
    });
  });

  it("falls back for anything that is not a colour", () => {
    expect(brandOf({ brandInk: "chartreuse", brandAccent: null })).toEqual(DEFAULT_BRAND);
  });
});

describe("luminance and contrast", () => {
  it("rates black against white as the widest contrast there is", () => {
    expect(Math.round(contrastRatio("#000000", "#ffffff"))).toBe(21);
  });

  it("rates a colour against itself as no contrast at all", () => {
    expect(contrastRatio("#1c2a4a", "#1c2a4a")).toBeCloseTo(1, 5);
  });

  it("does not care which way round the two colours come", () => {
    expect(contrastRatio("#1c2a4a", "#ffffff")).toBeCloseTo(
      contrastRatio("#ffffff", "#1c2a4a"),
      10,
    );
  });
});

describe("readableOn", () => {
  it("puts white on the platform's dark blue", () => {
    expect(readableOn(DEFAULT_BRAND.ink)).toBe(ON_DARK);
  });

  it("puts dark text on the platform's yellow", () => {
    // The case that matters: white on this would be close to unreadable.
    expect(readableOn(DEFAULT_BRAND.accent)).toBe(ON_LIGHT);
  });

  it("copes with a venue choosing something very pale", () => {
    expect(readableOn("#fffbe6")).toBe(ON_LIGHT);
  });

  it("copes with a venue choosing black", () => {
    expect(readableOn("#000000")).toBe(ON_DARK);
  });

  it("always picks the better of the two, whatever is chosen", () => {
    // Sampled across the space rather than cherry-picked. The promise is "the better one",
    // not "a good one" — see the next test for why those differ.
    const steps = ["00", "3a", "7f", "b4", "ff"];
    for (const r of steps) {
      for (const g of steps) {
        for (const b of steps) {
          const colour = `#${r}${g}${b}`;
          const picked = contrastRatio(colour, readableOn(colour));
          const other = contrastRatio(colour, readableOn(colour) === ON_DARK ? ON_LIGHT : ON_DARK);
          expect(picked).toBeGreaterThanOrEqual(other);
        }
      }
    }
  });

  it("cannot reach AA on a mid-tone, and does not pretend otherwise", () => {
    // #3a7fb4 is not a contrived value: it is an ordinary mid blue, the kind a venue picks. On
    // it, neither black nor white clears 4.5:1 — the best available is about 4.3. There is no
    // third choice that would do better without changing the colour they asked for.
    expect(meetsContrast("#3a7fb4")).toBe(false);
    expect(contrastRatio("#3a7fb4", readableOn("#3a7fb4"))).toBeLessThan(AA_CONTRAST);
    // A mid grey is the same story.
    expect(meetsContrast("#7a7a7a")).toBe(false);
  });

  it("clears AA on the colours most venues actually pick", () => {
    for (const colour of ["#1c2a4a", "#f5b000", "#000000", "#ffffff", "#7b1113", "#0b6e4f"]) {
      expect(meetsContrast(colour)).toBe(true);
    }
  });
});

describe("contrastWarning", () => {
  it("says nothing about a colour that reads fine", () => {
    expect(contrastWarning("#1c2a4a", "main")).toBeNull();
  });

  it("warns, with the number, about one that does not", () => {
    const warning = contrastWarning("#3a7fb4", "main");
    expect(warning).toMatch(/4\.5:1/);
    expect(warning).toMatch(/main/);
  });

  it("warns rather than refuses, because it is their brand", () => {
    // The shape of the answer is the decision: a string to show, not a validation failure.
    expect(typeof contrastWarning("#3a7fb4", "accent")).toBe("string");
  });
});

describe("brandStyle", () => {
  it("gives custom properties a page can set and forget", () => {
    // Tailwind's own token names, overridden on the element. A custom property is substituted
    // where it is declared, so an indirection would resolve at :root and never cascade.
    expect(brandStyle({ ink: "#1c2a4a", accent: "#f5b000" })).toEqual({
      "--color-brand-ink": "#1c2a4a",
      "--color-brand-on-ink": "#ffffff",
      "--color-brand-accent": "#f5b000",
      "--color-brand-on-accent": "#141414",
    });
  });

  it("emits nothing but colours", () => {
    for (const value of Object.values(brandStyle(brandOf({ brandInk: "javascript:alert(1)" })))) {
      expect(value).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});

describe("checkLogoUri", () => {
  it("accepts an https address", () => {
    expect(checkLogoUri("https://cdn.example/logo.png")).toEqual({
      ok: true,
      value: "https://cdn.example/logo.png",
    });
  });

  it("treats an empty box as no logo", () => {
    expect(checkLogoUri("   ")).toEqual({ ok: true, value: null });
  });

  it("refuses plain http, which breaks on a phone", () => {
    expect(checkLogoUri("http://cdn.example/logo.png")).toMatchObject({ ok: false });
  });

  it("refuses javascript: and data:", () => {
    // It goes into an img on a customer's card; neither has any business being there.
    expect(checkLogoUri("javascript:alert(1)")).toMatchObject({ ok: false });
    expect(checkLogoUri("data:image/svg+xml;base64,AAA")).toMatchObject({ ok: false });
  });

  it("refuses credentials embedded in the address", () => {
    expect(checkLogoUri("https://user:pass@cdn.example/logo.png")).toMatchObject({ ok: false });
  });

  it("refuses something that is not an address at all", () => {
    expect(checkLogoUri("my logo")).toMatchObject({ ok: false });
  });
});

describe("checkBranding", () => {
  const good = {
    organisationName: "Chintu Coffee",
    brandInk: "#101820",
    brandAccent: "#ffd166",
    logoUri: "https://cdn.example/logo.png",
    disclaimer: "A card for our regulars.",
  };

  it("accepts a tenant's own look", () => {
    const result = checkBranding(good, { sector: "general" });
    expect(result).toMatchObject({ valid: true });
    if (result.valid) {
      expect(result.value.disclaimer).toBe("A card for our regulars.");
      expect(result.value.brandInk).toBe("#101820");
      expect(result.warnings).toEqual([]);
    }
  });

  it("tidies the name without rejecting it", () => {
    const result = checkBranding({ ...good, organisationName: "  Chintu   Coffee " }, {
      sector: "general",
    });
    if (result.valid) expect(result.value.organisationName).toBe("Chintu Coffee");
  });

  it("refuses a colour that is not one", () => {
    expect(checkBranding({ ...good, brandInk: "navy" }, { sector: "general" })).toMatchObject({
      valid: false,
      field: "brandInk",
    });
  });

  it("warns about a colour that is hard to read on, without refusing it", () => {
    // It is their brand. Being told is the part that matters.
    const result = checkBranding({ ...good, brandInk: "#3a7fb4" }, { sector: "general" });
    expect(result).toMatchObject({ valid: true });
    if (result.valid) expect(result.warnings.join(" ")).toMatch(/readable/i);
  });

  it("keeps the mandatory wording for a gambling tenant, whatever was typed", () => {
    // Not a setting a manager can change (CLAUDE.md section 1).
    const result = checkBranding(
      { ...good, disclaimer: "Collect 6 stamps for a free spin!" },
      { sector: "gambling_betting" },
    );
    expect(result).toMatchObject({ valid: true });
    if (result.valid) {
      expect(result.value.disclaimer).toBe(MANDATORY_GAMBLING_DISCLAIMER);
      expect(result.warnings.join(" ")).toMatch(/standard wording/i);
    }
  });

  it("says nothing about the disclaimer when a gambling tenant leaves it alone", () => {
    const result = checkBranding(
      { ...good, disclaimer: MANDATORY_GAMBLING_DISCLAIMER },
      { sector: "gambling_betting" },
    );
    if (result.valid) expect(result.warnings.join(" ")).not.toMatch(/standard wording/i);
  });

  it("falls back to the standard wording when anyone empties the box", () => {
    const result = checkBranding({ ...good, disclaimer: "   " }, { sector: "general" });
    if (result.valid) expect(result.value.disclaimer).toBe(MANDATORY_GAMBLING_DISCLAIMER);
  });

  it("refuses a nameless business", () => {
    expect(checkBranding({ ...good, organisationName: " " }, { sector: "general" })).toMatchObject({
      valid: false,
      field: "organisationName",
    });
  });

  it("refuses a bad logo address, naming the field", () => {
    expect(checkBranding({ ...good, logoUri: "http://x.example/a.png" }, { sector: "general" }))
      .toMatchObject({ valid: false, field: "logoUri" });
  });
});

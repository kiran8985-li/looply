/**
 * A tenant's colours, and making them safe to use.
 *
 * Two problems to solve. The first is that a colour out of the database goes into a style
 * attribute, so anything that is not plainly a hex colour must never get that far. The second is
 * that a tenant can pick any colour they like, including a pale yellow, and the white text the
 * design assumes would then be invisible on it. So the foreground is CHOSEN from the colour
 * rather than fixed, and a venue cannot make its own dashboard unreadable by picking badly.
 */

import { DEFAULT_DISCLAIMER } from "./types";

/**
 * The wording a betting or gambling tenant must carry, and the default for everyone else.
 *
 * Re-exported from the shared constant rather than written twice, because the day these two
 * drift apart is the day a gambling venue is showing something it should not be.
 */
export const MANDATORY_GAMBLING_DISCLAIMER = DEFAULT_DISCLAIMER;

/** The platform's own colours, used until a tenant sets their own. */
export const DEFAULT_BRAND = { ink: "#1c2a4a", accent: "#f5b000" } as const;

/** Near-black and white, for text sitting ON a brand colour. */
export const ON_DARK = "#ffffff";
export const ON_LIGHT = "#141414";

export type Brand = { ink: string; accent: string };

/**
 * A six-digit hex colour, or null.
 *
 * Deliberately strict: three-digit shorthand, named colours and anything with a function call in
 * it are all refused rather than normalised, because the only thing this value is for is being
 * put into a style attribute. Accepting less means thinking harder about what else got through.
 */
export function normaliseHex(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

/** Whatever the database holds, reduced to two colours that are definitely colours. */
export function brandOf(organisation: {
  brandInk?: string | null;
  brandAccent?: string | null;
}): Brand {
  return {
    ink: normaliseHex(organisation.brandInk) ?? DEFAULT_BRAND.ink,
    accent: normaliseHex(organisation.brandAccent) ?? DEFAULT_BRAND.accent,
  };
}

/**
 * Relative luminance, as WCAG defines it. Not the same as "how bright does this look": the
 * channels are weighted for how the eye responds, which is why green counts for far more than
 * blue.
 */
export function luminance(hex: string): number {
  const colour = normaliseHex(hex) ?? DEFAULT_BRAND.ink;
  const channel = (pair: string) => {
    const value = parseInt(pair, 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const r = channel(colour.slice(1, 3));
  const g = channel(colour.slice(3, 5));
  const b = channel(colour.slice(5, 7));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colours, from 1 (identical) to 21 (black on white). */
export function contrastRatio(a: string, b: string): number {
  const first = luminance(a);
  const second = luminance(b);
  const light = Math.max(first, second);
  const dark = Math.min(first, second);
  return (light + 0.05) / (dark + 0.05);
}

/** WCAG AA for normal text. */
export const AA_CONTRAST = 4.5;

/**
 * Black or white text for a given background, whichever reads better on it.
 *
 * A venue that chooses a pale brand colour gets dark text rather than the white the design would
 * otherwise use, and nobody has to notice.
 *
 * This picks the BETTER of two, which is not the same as picking a good one. Against a mid-tone
 * — a mid grey, a muted olive — neither black nor white reaches AA; the best available is about
 * 4.47:1. There is no third choice that would fix it without changing the colour the venue
 * asked for, so the honest answer is to pick the better one here and tell them separately, with
 * `meetsContrast`, that this particular colour is hard to read on.
 */
export function readableOn(background: string): string {
  return contrastRatio(background, ON_DARK) >= contrastRatio(background, ON_LIGHT)
    ? ON_DARK
    : ON_LIGHT;
}

/** Whether text on this colour clears AA once `readableOn` has picked the better foreground. */
export function meetsContrast(background: string): boolean {
  return contrastRatio(background, readableOn(background)) >= AA_CONTRAST;
}

/**
 * What to tell someone choosing a colour, or null when there is nothing to say.
 *
 * A warning rather than a refusal: it is their brand, and a colour that falls a little short on
 * a heading is theirs to accept. Being told is the part that matters.
 */
export function contrastWarning(background: string, where: string): string | null {
  if (meetsContrast(background)) return null;
  const ratio = contrastRatio(background, readableOn(background)).toFixed(1);
  return `Text on your ${where} colour reaches ${ratio}:1, under the ${AA_CONTRAST}:1 that counts as readable. A darker or lighter shade would fix it.`;
}

/**
 * The custom properties a page sets so every component downstream picks the tenant's colours up
 * without being told about tenants.
 *
 * These are Tailwind's own theme variables, overridden on this element. That is deliberate and
 * it took a failing test to get right: a custom property is substituted where it is DECLARED,
 * not where it is used. An earlier version declared `--color-brand-ink: var(--brand-ink, …)` in
 * the theme, which resolves once at `:root`, bakes the fallback in, and then inherits that
 * fixed colour downwards — so setting `--brand-ink` on a wrapper changed nothing at all.
 * Redeclaring the token itself is what actually cascades.
 *
 * Returned as a plain object for a `style` attribute. Every value has been through
 * `normaliseHex` or is one of two constants, so none of them can carry anything but a colour.
 */
export function brandStyle(brand: Brand): Record<string, string> {
  return {
    "--color-brand-ink": brand.ink,
    "--color-brand-on-ink": readableOn(brand.ink),
    "--color-brand-accent": brand.accent,
    "--color-brand-on-accent": readableOn(brand.accent),
  };
}

/**
 * Editing a tenant's own look.
 *
 * One rule here is not a preference. A tenant in `gambling_betting` keeps the conservative
 * disclaimer, and no manager can edit it away (CLAUDE.md section 1). Everything else — their
 * name, their colours, their logo — is theirs.
 */

export type BrandingInput = {
  organisationName: string;
  brandInk: string;
  brandAccent: string;
  logoUri: string;
  disclaimer: string;
};

export type BrandingChecked = {
  valid: true;
  value: {
    organisationName: string;
    brandInk: string;
    brandAccent: string;
    logoUri: string | null;
    disclaimer: string;
  };
  /** Shown, not enforced: a colour that is hard to read on, or a disclaimer we overrode. */
  warnings: string[];
};

export type BrandingRefusal = {
  valid: false;
  field: keyof BrandingInput;
  message: string;
};

/**
 * A logo address.
 *
 * HTTPS only, and no credentials in it. The URL ends up in an `img` on the customer's card and
 * on the Wallet pass, so a plain http one would break the page on a phone and a `javascript:`
 * or `data:` one has no business being there at all.
 */
export function checkLogoUri(raw: string): { ok: true; value: string | null } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  if (trimmed.length > 500) return { ok: false, message: "That address is too long." };

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, message: "That is not a web address. It should start with https://" };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, message: "The logo address has to start with https:// so it loads on a phone." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, message: "Take the username and password out of that address." };
  }
  return { ok: true, value: parsed.toString() };
}

export function checkBranding(
  input: BrandingInput,
  context: { sector: "general" | "gambling_betting" },
): BrandingChecked | BrandingRefusal {
  const name = input.organisationName.trim().replace(/\s+/g, " ");
  if (name.length < 2) {
    return { valid: false, field: "organisationName", message: "Give the business a name." };
  }
  if (name.length > 120) {
    return { valid: false, field: "organisationName", message: "That name is too long." };
  }

  const ink = normaliseHex(input.brandInk);
  if (!ink) {
    return { valid: false, field: "brandInk", message: "Use a colour like #1c2a4a." };
  }
  const accent = normaliseHex(input.brandAccent);
  if (!accent) {
    return { valid: false, field: "brandAccent", message: "Use a colour like #f5b000." };
  }

  const logo = checkLogoUri(input.logoUri);
  if (!logo.ok) return { valid: false, field: "logoUri", message: logo.message };

  const warnings: string[] = [];
  for (const [colour, where] of [
    [ink, "main"],
    [accent, "highlight"],
  ] as const) {
    const warning = contrastWarning(colour, where);
    if (warning) warnings.push(warning);
  }

  // The one thing on this screen that is not theirs to decide.
  let disclaimer = input.disclaimer.trim().replace(/\s+/g, " ");
  if (context.sector === "gambling_betting") {
    if (disclaimer && disclaimer !== MANDATORY_GAMBLING_DISCLAIMER) {
      warnings.push(
        "A betting or gambling venue keeps the standard wording, so the disclaimer has been left as it was.",
      );
    }
    disclaimer = MANDATORY_GAMBLING_DISCLAIMER;
  } else if (!disclaimer) {
    disclaimer = MANDATORY_GAMBLING_DISCLAIMER;
  } else if (disclaimer.length > 300) {
    return { valid: false, field: "disclaimer", message: "Keep the disclaimer under 300 characters." };
  }

  return {
    valid: true,
    value: {
      organisationName: name,
      brandInk: ink,
      brandAccent: accent,
      logoUri: logo.value,
      disclaimer,
    },
    warnings,
  };
}

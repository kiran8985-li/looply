/**
 * The two things about a venue that the platform cannot guess, and must not assume.
 *
 * A time zone, because "one stamp per calendar day" is measured in the venue's own day and a
 * venue abroad rolls over at its own midnight, not London's (CLAUDE.md rule 6.2). And a country,
 * because Google Wallet uses it to decide what to show a holder who is travelling.
 *
 * Neither is derived from the other. One time zone can cover several countries — Europe/Zurich
 * is Switzerland and Liechtenstein, America/New_York is the United States and Canada — so
 * guessing would be wrong for somebody, silently, on their pass.
 */

export type VenueSettingsInput = { timeZone: string; countryCode: string };

export type VenueSettingsChecked =
  | { valid: true; value: VenueSettingsInput }
  | { valid: false; field: "timeZone" | "countryCode"; message: string };

/** Whether this runtime recognises the zone. The list is the platform's, not ours to hard-code. */
export function isKnownTimeZone(zone: string): boolean {
  try {
    // Throws RangeError for a zone it does not know.
    new Intl.DateTimeFormat("en-GB", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export function checkVenueSettings(input: VenueSettingsInput): VenueSettingsChecked {
  const zone = input.timeZone.trim();
  if (!zone) {
    return { valid: false, field: "timeZone", message: "Choose the venue's time zone." };
  }
  if (!isKnownTimeZone(zone)) {
    return {
      valid: false,
      field: "timeZone",
      message: `"${zone}" is not a time zone this system knows. Use a name like Europe/London.`,
    };
  }

  const country = input.countryCode.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) {
    return {
      valid: false,
      field: "countryCode",
      message: "Use the two-letter country code, such as GB or IE.",
    };
  }

  return { valid: true, value: { timeZone: zone, countryCode: country } };
}

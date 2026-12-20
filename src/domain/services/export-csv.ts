/**
 * CSV export. Plain strings in, plain string out: no framework, no database.
 *
 * Mobile numbers and names are customer data, so the export is manager-only and every download
 * is written to the audit log by the caller.
 */

export type CsvRow = readonly (string | number | null | undefined)[];

/**
 * Escapes a value for CSV. A leading =, +, - or @ is prefixed with an apostrophe so a
 * spreadsheet treats it as text rather than a formula.
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(header: CsvRow, rows: readonly CsvRow[]): string {
  const lines = [header, ...rows].map((row) => row.map(csvCell).join(","));
  // CRLF and a trailing newline: what Excel expects.
  return `${lines.join("\r\n")}\r\n`;
}

/** A filename a manager can tell apart six months later. */
export function exportFilename(what: string, venueSlug: string, at: Date): string {
  const stamp = at.toISOString().slice(0, 10);
  return `looply-${venueSlug}-${what}-${stamp}.csv`;
}

/**
 * Where an emailed link may send someone afterwards.
 *
 * The `next` parameter arrives in a URL we put in an email, so it is attacker-controllable in
 * exactly the way that matters: a message that looks like it came from the venue, with a link
 * that starts at the venue's own domain and ends somewhere else. Anything that is not plainly a
 * path on this site becomes the dashboard.
 */

export const DEFAULT_NEXT = "/dashboard";

export function safeNext(raw: string | null | undefined): string {
  if (!raw) return DEFAULT_NEXT;

  // "//evil.example" and "/\evil.example" are protocol-relative URLs, not paths: browsers
  // follow them off-site. A path has exactly one leading slash.
  if (!raw.startsWith("/")) return DEFAULT_NEXT;
  if (raw.startsWith("//") || raw.startsWith("/\\")) return DEFAULT_NEXT;

  // A backslash is treated as a slash by some browsers, and a control character or a newline
  // can split a header. Neither belongs in a path we generated.
  if (/[\\\u0000-\u001f\u007f]/.test(raw)) return DEFAULT_NEXT;

  return raw;
}

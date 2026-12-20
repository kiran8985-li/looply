/**
 * Card tokens: 128 random bits, base64url. Public URLs never carry a sequential id
 * (CLAUDE.md section 8). Never logged.
 */

import { randomBytes } from "node:crypto";

export function newCardToken(): string {
  return randomBytes(16).toString("base64url");
}

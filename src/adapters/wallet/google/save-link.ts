/**
 * The "Add to Google Wallet" link: a JWT signed with the service account, opened as
 * https://pay.google.com/gp/v/save/<jwt>
 *
 * Claim shape checked against the live docs on 20 Dec 2026:
 *   https://developers.google.com/wallet/retail/loyalty-cards/use-cases/jwt
 */

import jwt from "jsonwebtoken";
import type { ServiceAccount } from "./credentials";
import type { LoyaltyObjectPayload } from "./types";

export const SAVE_URL_PREFIX = "https://pay.google.com/gp/v/save/";

/**
 * Google rejects a very long save URL, and so do some browsers. The object is created through
 * the REST API first, so the token here only has to reference it by id — but if a future change
 * puts the whole object in the JWT, this guard is what will catch it.
 */
const MAX_SAVE_URL_LENGTH = 1800;

export function buildSaveUrl(
  serviceAccount: ServiceAccount,
  object: LoyaltyObjectPayload | { id: string; classId: string },
  options: { origins?: string[] } = {},
): string {
  const token = jwt.sign(
    {
      iss: serviceAccount.client_email,
      aud: "google",
      typ: "savetowallet",
      iat: Math.floor(Date.now() / 1000),
      origins: options.origins ?? [],
      payload: { loyaltyObjects: [object] },
    },
    serviceAccount.private_key,
    { algorithm: "RS256" },
  );

  const url = `${SAVE_URL_PREFIX}${token}`;
  if (url.length > MAX_SAVE_URL_LENGTH) {
    throw new Error(
      `Google Wallet save link is ${url.length} characters, over the ${MAX_SAVE_URL_LENGTH} limit. ` +
        "Reference the object by id instead of sending it whole.",
    );
  }
  return url;
}

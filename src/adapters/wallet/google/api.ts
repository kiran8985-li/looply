/**
 * The Google Wallet REST API, the small part of it this card uses.
 *
 * Field names and enum values were checked against the live reference on 20 Dec 2026:
 *   https://developers.google.com/wallet/reference/rest/v1/loyaltyclass
 *   https://developers.google.com/wallet/reference/rest/v1/loyaltyobject
 *
 * Authentication is a service-account access token from google-auth-library, with the single
 * scope the API needs.
 */

import { GoogleAuth } from "google-auth-library";
import type { ServiceAccount } from "./credentials";
import type { LoyaltyClassPayload, LoyaltyObjectPayload } from "./types";

export const WALLET_SCOPE = "https://www.googleapis.com/auth/wallet_object.issuer";
export const WALLET_BASE_URL = "https://walletobjects.googleapis.com/walletobjects/v1";

/**
 * How long one call to Google may take before we give up on it.
 *
 * `fetch` has no timeout of its own, and these calls are retried: without this, Google hanging
 * would hold up the staff member who just tapped Approve, three times over. Ten seconds is far
 * longer than a healthy call and short enough not to block a counter.
 */
export const WALLET_REQUEST_TIMEOUT_MS = 10_000;

/** Everything the adapter needs from the network, so tests can replace it wholesale. */
export interface WalletApi {
  getClass(classId: string): Promise<LoyaltyClassPayload | null>;
  insertClass(payload: LoyaltyClassPayload): Promise<void>;
  patchClass(classId: string, payload: Partial<LoyaltyClassPayload>): Promise<void>;
  getObject(objectId: string): Promise<LoyaltyObjectPayload | null>;
  insertObject(payload: LoyaltyObjectPayload): Promise<void>;
  patchObject(objectId: string, payload: Partial<LoyaltyObjectPayload>): Promise<void>;
}

export class GoogleWalletApi implements WalletApi {
  private readonly auth: GoogleAuth;

  constructor(
    serviceAccount: ServiceAccount,
    private readonly baseUrl: string = WALLET_BASE_URL,
    private readonly timeoutMs: number = WALLET_REQUEST_TIMEOUT_MS,
  ) {
    this.auth = new GoogleAuth({
      credentials: {
        client_email: serviceAccount.client_email,
        private_key: serviceAccount.private_key,
      },
      scopes: [WALLET_SCOPE],
    });
  }

  private async request(
    method: "GET" | "POST" | "PATCH",
    path: string,
    body?: unknown,
  ): Promise<Response> {
    const token = await this.auth.getAccessToken();
    if (!token) throw new Error("Google Wallet: could not get an access token.");

    return fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
  }

  /** Google answers 404 for a class or object that does not exist yet; that is not an error. */
  private async getOrNull<T>(path: string): Promise<T | null> {
    const response = await this.request("GET", path);
    if (response.status === 404) return null;
    await throwIfFailed(response, `GET ${path}`);
    return (await response.json()) as T;
  }

  async getClass(classId: string) {
    return this.getOrNull<LoyaltyClassPayload>(`/loyaltyClass/${encodeURIComponent(classId)}`);
  }

  async insertClass(payload: LoyaltyClassPayload) {
    await throwIfFailed(await this.request("POST", "/loyaltyClass", payload), "insert class");
  }

  async patchClass(classId: string, payload: Partial<LoyaltyClassPayload>) {
    const path = `/loyaltyClass/${encodeURIComponent(classId)}`;
    await throwIfFailed(await this.request("PATCH", path, payload), "patch class");
  }

  async getObject(objectId: string) {
    return this.getOrNull<LoyaltyObjectPayload>(`/loyaltyObject/${encodeURIComponent(objectId)}`);
  }

  async insertObject(payload: LoyaltyObjectPayload) {
    await throwIfFailed(await this.request("POST", "/loyaltyObject", payload), "insert object");
  }

  async patchObject(objectId: string, payload: Partial<LoyaltyObjectPayload>) {
    const path = `/loyaltyObject/${encodeURIComponent(objectId)}`;
    await throwIfFailed(await this.request("PATCH", path, payload), "patch object");
  }
}

async function throwIfFailed(response: Response, what: string): Promise<void> {
  if (response.ok) return;
  // Google's error bodies carry no customer data, but they can be long; keep it short and
  // never include the access token.
  const detail = (await response.text().catch(() => "")).slice(0, 400);
  throw new Error(`Google Wallet ${what} failed: ${response.status} ${detail}`);
}

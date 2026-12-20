/**
 * The service account, read from GOOGLE_SERVICE_ACCOUNT_JSON (base64 of the JSON key file).
 *
 * The key never appears in the repository, in a log or in an error message: the only thing this
 * module ever reports is whether it could be parsed.
 */

import { z } from "zod";
import { env } from "@/config/env";

const serviceAccountSchema = z.object({
  client_email: z.string().email(),
  private_key: z.string().min(1),
});

export type ServiceAccount = z.infer<typeof serviceAccountSchema>;

export function readServiceAccount(): ServiceAccount {
  const raw = env().GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is not set.");

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(raw, "base64").toString("utf8"));
  } catch {
    throw new Error(
      "GOOGLE_SERVICE_ACCOUNT_JSON is not valid base64-encoded JSON. Re-encode the key file.",
    );
  }

  const result = serviceAccountSchema.safeParse(parsed);
  if (!result.success) {
    // Deliberately does not echo the value.
    throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is missing client_email or private_key.");
  }
  // A key copied through a shell often arrives with literal \n.
  return { ...result.data, private_key: result.data.private_key.replace(/\\n/g, "\n") };
}

export function issuerId(): string {
  const id = env().GOOGLE_WALLET_ISSUER_ID;
  if (!id) throw new Error("GOOGLE_WALLET_ISSUER_ID is not set.");
  return id;
}

/**
 * Environment variables, parsed once with zod.
 *
 * Only names live in the repository; values live in .env.local on the owner's machine and in
 * Vercel's environment variables. The app must build, run and pass its tests with no Wallet
 * variables set at all (CLAUDE.md section 3).
 */

import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1).optional(),
  DIRECT_URL: z.string().min(1).optional(),
  APP_BASE_URL: z.string().url().default("http://localhost:3000"),
  /**
   * Registrations allowed per venue per 10 minutes from one address. Customers on the venue's
   * wifi share an address, so this is a blunt instrument against a script, not the real
   * protection — staff approval is. Raise it if a busy night trips it.
   */
  JOIN_RATE_LIMIT_PER_10_MIN: z.coerce.number().int().positive().max(100000).default(60),
  /**
   * New businesses allowed per hour across the whole deployment. A blunt guard against a script
   * filling the database with tenants; a real venue signs up once.
   *
   * Configurable for the same reason the join limit is: the end-to-end suite creates tenants of
   * its own, and since the counting became shared it survives between runs and would trip.
   */
  SIGNUP_RATE_LIMIT_PER_HOUR: z.coerce.number().int().positive().max(100000).default(20),
  /**
   * Lets a scheduler call /api/outbox/drain. Without it the endpoint is off, not open.
   */
  CRON_SECRET: z.string().min(16).optional(),
  /**
   * Who may see the platform overview, which is the only screen that looks across tenants.
   * Comma-separated email addresses.
   *
   * Here rather than in the database on purpose: a tenant's manager can add staff and change
   * roles, and none of that may ever become a route to another business's data. Granting this
   * takes a deploy. Empty means nobody, which is the right default.
   */
  PLATFORM_ADMIN_EMAILS: z.string().optional(),
  /**
   * Runs this deployment as a public demo: anyone can sign up and is signed in without a
   * password. For showing the product, never for a venue holding real customers. Off unless
   * set to "true", and the app says so on every screen when it is on.
   */
  DEMO_MODE: z
    .string()
    .optional()
    .transform((value) => value === "true"),

  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1).optional(),
  /**
   * Supabase's secret key: `sb_secret_...`, or a legacy `service_role` JWT. It bypasses every
   * row-level policy, so it is server-only and must never reach the browser. Supabase deprecates
   * the legacy name in early 2027; the variable keeps its name and takes either.
   */
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),

  APPLE_PASS_TYPE_ID: z.string().min(1).optional(),
  APPLE_TEAM_ID: z.string().min(1).optional(),
  APPLE_PASS_CERT_PEM: z.string().min(1).optional(),
  APPLE_PASS_KEY_PEM: z.string().min(1).optional(),
  APPLE_PASS_KEY_PASSPHRASE: z.string().optional(),
  APPLE_WWDR_CERT_PEM: z.string().min(1).optional(),

  GOOGLE_WALLET_ISSUER_ID: z.string().min(1).optional(),
  GOOGLE_SERVICE_ACCOUNT_JSON: z.string().min(1).optional(),
});

export type Env = z.infer<typeof schema>;

function blankToUndefined(value: string | undefined): string | undefined {
  return value === undefined || value.trim() === "" ? undefined : value;
}

let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  const raw = Object.fromEntries(
    Object.keys(schema.shape).map((key) => [key, blankToUndefined(process.env[key])]),
  );
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration — ${issues}`);
  }
  cached = parsed.data;
  return cached;
}

/** Only for tests, which set variables between cases. */
export function resetEnvCache(): void {
  cached = null;
}

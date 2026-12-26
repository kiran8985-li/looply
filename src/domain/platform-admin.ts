/**
 * Who may look across every tenant, and what they may see.
 *
 * This is the one place in the product that crosses the boundary rule 12 exists to protect, so
 * it is worth being explicit about the shape of the exception rather than leaving it implied.
 *
 * WHO. Platform admins are named in an environment variable, not in a database column and not
 * by a role on the `staff` table. That is deliberate: a tenant's manager can add staff, change
 * roles and edit settings, and none of those should ever be a route to seeing another business's
 * data. Being an admin therefore cannot be granted from inside the running app at all — it takes
 * a deploy, by somebody with access to the hosting account.
 *
 * WHAT. Counts and configuration. How many venues a business has, how many cards it has issued,
 * whether its campaign has quietly ended. Never a customer's name, never a mobile number, never
 * a card token. The operator of a platform does not need to read a café's customer list to run
 * the platform, and a tenant handing over its customers' details did not agree to that.
 */

/**
 * The admins, from the raw environment value.
 *
 * Empty by default. A deployment with nothing set has no platform admin at all, which is the
 * right default: the dangerous mistake is an admin nobody meant to create.
 */
export function parseAdminEmails(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.includes("@") && entry.length > 3);
}

/**
 * Whether this person is one.
 *
 * Case and surrounding space are ignored, because the variable is typed by a human into a
 * hosting dashboard. Nothing else is: a near-miss is not a match.
 */
export function isPlatformAdmin(email: string | null | undefined, admins: string[]): boolean {
  if (!email) return false;
  const normalised = email.trim().toLowerCase();
  if (!normalised) return false;
  return admins.includes(normalised);
}

/** One line per tenant on the overview. Aggregates only — nothing here identifies a person. */
export type TenantSummary = {
  organisationId: string;
  organisationName: string;
  sector: "general" | "gambling_betting";
  createdAt: Date;
  venues: number;
  staff: number;
  /** Cards issued across every campaign this tenant has run. */
  cards: number;
  /** Stamps recorded in the last 30 days: whether anyone is actually using it. */
  recentStamps: number;
  /** Null when the tenant has never had a campaign. */
  campaignEndsAt: Date | null;
  campaignName: string | null;
};

export type TenantHealth =
  | { state: "running"; note: string }
  | { state: "attention"; note: string };

/**
 * What an operator actually wants to know at a glance: which businesses need a word.
 *
 * A tenant with no campaign cannot issue a card. A tenant whose campaign has ended is showing
 * every customer "this card has finished". A tenant with a campaign and no stamps for a month
 * has either stopped using it or never started.
 */
export function tenantHealth(summary: TenantSummary, now: Date): TenantHealth {
  if (summary.campaignEndsAt === null) {
    return { state: "attention", note: "No card has ever been set up." };
  }
  if (summary.campaignEndsAt.getTime() <= now.getTime()) {
    return { state: "attention", note: "Their card has ended. Customers are told it is finished." };
  }
  if (summary.cards === 0) {
    return { state: "attention", note: "A card is running, but nobody has signed up yet." };
  }
  if (summary.recentStamps === 0) {
    return { state: "attention", note: "No stamps in the last 30 days." };
  }
  return { state: "running", note: `${summary.recentStamps} stamps in the last 30 days.` };
}

/**
 * The order an operator wants to read them in.
 *
 * Learned from looking at the real page rather than imagined: with ninety businesses on it,
 * alphabetical or oldest-first is useless. The ones needing a word come first, because they
 * are the only reason to open the page; then the busiest, because those are the business.
 */
export function sortForOperator(summaries: TenantSummary[], now: Date): TenantSummary[] {
  return [...summaries].sort((a, b) => {
    const aNeeds = tenantHealth(a, now).state === "attention" ? 0 : 1;
    const bNeeds = tenantHealth(b, now).state === "attention" ? 0 : 1;
    if (aNeeds !== bNeeds) return aNeeds - bNeeds;
    if (a.recentStamps !== b.recentStamps) return b.recentStamps - a.recentStamps;
    // A stable last resort, so the list does not shuffle between refreshes.
    return a.organisationName.localeCompare(b.organisationName);
  });
}

/** Narrowing a long list by name. Nothing clever: an operator is looking for one business. */
export function matchesSearch(summary: TenantSummary, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return summary.organisationName.toLowerCase().includes(needle);
}

/** The totals across every tenant, for the top of the page. */
export function platformTotals(
  summaries: TenantSummary[],
  now: Date,
): {
  tenants: number;
  venues: number;
  cards: number;
  recentStamps: number;
  needingAttention: number;
} {
  return {
    tenants: summaries.length,
    venues: summaries.reduce((total, row) => total + row.venues, 0),
    cards: summaries.reduce((total, row) => total + row.cards, 0),
    recentStamps: summaries.reduce((total, row) => total + row.recentStamps, 0),
    // Counted from the same function the rows use, so the number at the top can never
    // disagree with the badges underneath it.
    needingAttention: summaries.filter((row) => tenantHealth(row, now).state === "attention")
      .length,
  };
}

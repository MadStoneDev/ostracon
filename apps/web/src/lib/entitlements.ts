/**
 * Ostracon+ (supporter) status and what it unlocks. Import-free for
 * `node --test`; the server side is src/lib/server/entitlements.ts and the
 * route is GET /api/me/entitlements (docs/api.md).
 */

/**
 * Perks an Ostracon+ supporter gets. The server enforces each one:
 * "schedule" (posting later) and "stats" (Your stats, /profile/analytics).
 * Story covers are free for everyone (F.31) and aren't a perk.
 */
export const PLUS_FEATURES = ["schedule", "stats"] as const;
export type PlusFeature = (typeof PLUS_FEATURES)[number];

export type SubscriptionRow = {
  status: string | null;
  current_period_end: string | null;
};

/**
 * A supporter has a subscription that is active (or past due, while Stripe
 * retries the payment) and whose paid period hasn't ended.
 */
export function isActiveSupport(rows: SubscriptionRow[], now: Date = new Date()): boolean {
  return rows.some(
    (s) =>
      (s.status === "active" || s.status === "past_due") &&
      (!s.current_period_end || Date.parse(s.current_period_end) > now.getTime()),
  );
}

export type Entitlements = {
  plus: boolean;
  features: PlusFeature[];
};

export function entitlementsFor(plus: boolean): Entitlements {
  return { plus, features: plus ? [...PLUS_FEATURES] : [] };
}

export const PLUS_REQUIRED_MESSAGE = "Scheduling posts is an Ostracon+ perk.";

/**
 * Does this save schedule a post for later? A time in the future (a minute's
 * grace for clocks) that isn't the time it already had: a post scheduled
 * while someone was a supporter keeps its time if they edit it later.
 */
export function schedulesPost(
  scheduledFor: string | null | undefined,
  alreadyScheduledFor: string | null | undefined = null,
  now: Date = new Date(),
): boolean {
  if (!scheduledFor) return false;
  const at = Date.parse(scheduledFor);
  if (Number.isNaN(at) || at <= now.getTime() + 60_000) return false;
  if (alreadyScheduledFor && Date.parse(alreadyScheduledFor) === at) return false;
  return true;
}

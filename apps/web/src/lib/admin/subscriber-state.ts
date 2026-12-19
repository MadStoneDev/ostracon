/**
 * Ostracon+ subscriber states for the admin, from the subscriptions table
 * (kept in step by the Stripe webhook). Import-free for `node --test`.
 */

export type SubscriberState = "active" | "cancelling" | "cancelled" | "failed_payment" | "other";

export type SubscriptionRow = {
  status: string | null;
  cancel_at?: string | null;
  cancelled_at?: string | null;
  current_period_end?: string | null;
  stripe_subscription_id?: string | null;
  stripe_checkout_id?: string | null;
};

/**
 * active: paying, renewing. cancelling: still active but set to end
 * (cancel_at). cancelled: cancelled or expired, or its period is over. failed_payment: past_due
 * (Stripe is retrying the card) or paused.
 */
export function subscriberState(row: SubscriptionRow, now: Date = new Date()): SubscriberState {
  switch (row.status) {
    case "active":
      // Over, as isActiveSupport() sees it: a grant's end date, say.
      if (row.current_period_end && Date.parse(row.current_period_end) <= now.getTime()) return "cancelled";
      return row.cancel_at ? "cancelling" : "active";
    case "cancelled":
    case "expired":
      return "cancelled";
    case "past_due":
    case "paused":
      return "failed_payment";
    default:
      return "other";
  }
}

/** Given by staff (grant_plus(), migration 035), not paid for. */
export function isStaffGrant(row: SubscriptionRow): boolean {
  return !row.stripe_subscription_id && !row.stripe_checkout_id;
}

/** The one that says how they are now: newest first in, a live one before any that's over. */
export function currentSubscription<T extends SubscriptionRow>(rows: readonly T[], now: Date = new Date()): T | null {
  const live = (r: T) => ["active", "cancelling"].includes(subscriberState(r, now));
  return rows.find((r) => live(r) && !isStaffGrant(r)) ?? rows.find(live) ?? rows[0] ?? null;
}

export const SUBSCRIBER_STATE_LABELS: Record<SubscriberState, string> = {
  active: "Active",
  cancelling: "Cancelling at period end",
  cancelled: "Cancelled",
  failed_payment: "Failed payment",
  other: "Unknown",
};

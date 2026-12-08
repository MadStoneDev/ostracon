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
};

/**
 * active: paying, renewing. cancelling: still active but set to end
 * (cancel_at). cancelled: cancelled or expired. failed_payment: past_due
 * (Stripe is retrying the card) or paused.
 */
export function subscriberState(row: SubscriptionRow): SubscriberState {
  switch (row.status) {
    case "active":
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

export const SUBSCRIBER_STATE_LABELS: Record<SubscriberState, string> = {
  active: "Active",
  cancelling: "Cancelling at period end",
  cancelled: "Cancelled",
  failed_payment: "Failed payment",
  other: "Unknown",
};

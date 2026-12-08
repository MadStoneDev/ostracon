import { createAdminClient } from "@/utils/supabase/admin";
import { entitlementsFor, isActiveSupport, type Entitlements, type SubscriptionRow } from "@/lib/entitlements";

/**
 * Ostracon+ status, read with the service role (subscriptions are private).
 * Server only. A failed lookup counts as not a supporter, logged.
 */
export async function isSupporter(userId: string): Promise<boolean> {
  const { data, error } = await createAdminClient()
    .from("subscriptions")
    .select("status, current_period_end")
    .eq("profile_id", userId);
  if (error) {
    console.error("[entitlements] lookup failed:", error.message);
    return false;
  }
  return isActiveSupport((data ?? []) as SubscriptionRow[]);
}

export async function entitlementsOf(userId: string): Promise<Entitlements> {
  return entitlementsFor(await isSupporter(userId));
}

import { createAdminClient } from "@/utils/supabase/admin";
import { failure, type WriteFailure } from "@/lib/server/write-auth";
import {
  PLUS_REQUIRED_MESSAGES,
  entitlementsFor,
  isActiveSupport,
  type Entitlements,
  type PlusFeature,
  type SubscriptionRow,
} from "@/lib/entitlements";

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

/** Does this user have this Ostracon+ perk now? (False if the lookup fails.) */
export async function hasPerk(userId: string, perk: PlusFeature): Promise<boolean> {
  return (await entitlementsOf(userId)).features.includes(perk);
}

/** null: they have the perk. Otherwise the refusal (403, "plus_required"). */
export async function perkRefusal(
  userId: string,
  perk: PlusFeature,
): Promise<(WriteFailure & { code: "plus_required" }) | null> {
  if (await hasPerk(userId, perk)) return null;
  return { ...failure(PLUS_REQUIRED_MESSAGES[perk], 403), code: "plus_required" };
}

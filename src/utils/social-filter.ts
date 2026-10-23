import type { SupabaseClient } from "@supabase/supabase-js";

export type SocialFilter = {
  blockedUserIds: string[];
  mutedUserIds: string[];
  /** All ids to exclude from feeds (blocked OR muted) */
  hiddenUserIds: string[];
  /** Users who blocked the viewer — viewer shouldn't see their posts either */
  reverseBlockedUserIds: string[];
};

/**
 * Fetches the viewer's social graph of blocked/muted users.
 * Returns empty arrays when no user is authenticated.
 * Blocks are mutual in effect: if A blocks B, neither sees the other's posts.
 */
export async function getSocialFilter(
  supabase: SupabaseClient,
  viewerId: string | null,
): Promise<SocialFilter> {
  const empty: SocialFilter = {
    blockedUserIds: [],
    mutedUserIds: [],
    hiddenUserIds: [],
    reverseBlockedUserIds: [],
  };
  if (!viewerId) return empty;

  const [{ data: blocks }, { data: mutes }, { data: reverseBlocks }] = await Promise.all([
    supabase.from("blocked_users").select("blocked_id").eq("blocker_id", viewerId),
    supabase.from("muted_users").select("muted_id").eq("muter_id", viewerId),
    supabase.from("blocked_users").select("blocker_id").eq("blocked_id", viewerId),
  ]);

  const blockedUserIds = (blocks ?? []).map((r: { blocked_id: string }) => r.blocked_id);
  const mutedUserIds = (mutes ?? []).map((r: { muted_id: string }) => r.muted_id);
  const reverseBlockedUserIds = (reverseBlocks ?? []).map(
    (r: { blocker_id: string }) => r.blocker_id,
  );

  const hidden = new Set<string>([
    ...blockedUserIds,
    ...mutedUserIds,
    ...reverseBlockedUserIds,
  ]);

  return {
    blockedUserIds,
    mutedUserIds,
    hiddenUserIds: Array.from(hidden),
    reverseBlockedUserIds,
  };
}

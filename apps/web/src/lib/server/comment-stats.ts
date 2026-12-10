import type { SupabaseClient } from "@supabase/supabase-js";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";

/**
 * Comment counts and whether the viewer commented, one row per post
 * (fragment_comment_stats, migration 021), read as the viewer. Feeds and
 * profiles used to download every comment row of the page just to count
 * them (F.20). Until the migration is run, falls back to that.
 */
export async function loadCommentStats(
  supabase: SupabaseClient,
  ids: string[],
  viewerId: string | null | undefined,
  ownAnonymousPostIds: ReadonlySet<string> = new Set(),
): Promise<{ counts: Map<string, number>; commented: Set<string> }> {
  const counts = new Map<string, number>();
  const commented = new Set<string>();
  if (!ids.length) return { counts, commented };
  const { data, error } = await supabase.rpc("fragment_comment_stats", { p_fragment_ids: ids });
  if (!error) {
    for (const r of (data ?? []) as { fragment_id: string; comment_count: number; viewer_commented: boolean }[]) {
      counts.set(r.fragment_id, r.comment_count);
      if (r.viewer_commented) commented.add(r.fragment_id);
    }
    return { counts, commented };
  }
  const { data: rows } = await supabase
    .from("fragment_comments")
    .select("fragment_id, user_id")
    .in("fragment_id", ids)
    .is("deleted_at", null);
  for (const r of (rows ?? []) as { fragment_id: string; user_id: string }[]) {
    counts.set(r.fragment_id, (counts.get(r.fragment_id) ?? 0) + 1);
    // On their own anonymous post the author comments as the placeholder.
    if (
      (viewerId && r.user_id === viewerId) ||
      (isAnonymousAuthor(r.user_id) && ownAnonymousPostIds.has(r.fragment_id))
    ) {
      commented.add(r.fragment_id);
    }
  }
  return { counts, commented };
}

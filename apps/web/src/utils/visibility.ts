import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Returns the set of user_ids whose `followers`/`mutuals` posts the viewer
 * is allowed to see. Used by feed queries to strip posts they shouldn't
 * be able to see even though they survive the initial filter.
 */
export async function getVisibilityContext(
  supabase: SupabaseClient,
  viewerId: string | null,
): Promise<{
  followingIds: Set<string>;
  mutualIds: Set<string>;
}> {
  if (!viewerId) {
    return { followingIds: new Set(), mutualIds: new Set() };
  }

  const [{ data: following }, { data: followers }] = await Promise.all([
    supabase.from("follows").select("following_id").eq("follower_id", viewerId),
    supabase.from("follows").select("follower_id").eq("following_id", viewerId),
  ]);

  const followingIds = new Set(
    (following ?? []).map((r: { following_id: string }) => r.following_id),
  );
  const followerIds = new Set(
    (followers ?? []).map((r: { follower_id: string }) => r.follower_id),
  );

  const mutualIds = new Set<string>();
  for (const id of followingIds) if (followerIds.has(id)) mutualIds.add(id);

  return { followingIds, mutualIds };
}

/**
 * Returns true if `viewerId` is allowed to see a post with this visibility
 * authored by `authorId`. Callers should apply this as a post-query filter
 * for feed lists, and as a gate on detail pages.
 */
export function canViewByVisibility(
  visibility: string | null | undefined,
  authorId: string,
  viewerId: string | null,
  ctx: { followingIds: Set<string>; mutualIds: Set<string> },
): boolean {
  // Author always sees their own posts
  if (viewerId && viewerId === authorId) return true;
  const v = visibility ?? "public";
  switch (v) {
    case "public":
      return true;
    case "followers":
      return !!viewerId && ctx.followingIds.has(authorId);
    case "mutuals":
      return !!viewerId && ctx.mutualIds.has(authorId);
    case "ghost":
      // Ghost = Link only: never in feeds, but direct-link viewing is allowed
      return false;
    default:
      // "archived" (its community was deleted) is its writer's only, and
      // anything unknown stays closed.
      return false;
  }
}

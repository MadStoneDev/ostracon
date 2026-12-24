import type { SupabaseClient } from "@supabase/supabase-js";
import { ANONYMOUS_USER_ID } from "@ostracon/shared/anonymous";
import { ARCHIVED_VISIBILITY } from "@ostracon/shared/post-rules";
import { shownProfileColour, type ProfileColourId } from "@ostracon/shared/profile-colours";
import { FOLLOW_LIST_LIMIT } from "@ostracon/shared/profile-copy";

export type PublicProfile = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  cover_url: string | null;
  bio: string | null;
  is_private: boolean | null;
  is_verified: boolean | null;
  created_at: string | null;
  /** Ostracon+ supporter (public: is_supporter(), migration 014). */
  supporter?: boolean;
  /** The colour they picked, while they're a supporter (else null: the ordinary look). */
  profileColour?: ProfileColourId | null;
};

export type Relationship = {
  following: boolean;
  followsYou: boolean;
  blocked: boolean;
  muted: boolean;
  followers: number;
  followingCount: number;
};

export async function profileByUsername(supabase: SupabaseClient, username: string): Promise<PublicProfile | null> {
  const profile = await profileRow(supabase, username);
  if (!profile) return null;
  return withBadge(profile, await isSupporter(supabase, profile.id));
}

/**
 * A profile with the viewer's relationship to it: the supporter check and
 * the relationship run side by side once the id is known (two round trips,
 * not three).
 */
export async function profileWithRelationship(
  supabase: SupabaseClient,
  username: string,
  viewerId: string,
): Promise<{ profile: PublicProfile | null; rel: Relationship | null }> {
  const row = await profileRow(supabase, username);
  if (!row) return { profile: null, rel: null };
  const [supporter, rel] = await Promise.all([isSupporter(supabase, row.id), relationship(supabase, viewerId, row.id)]);
  return { profile: withBadge(row, supporter), rel };
}

type ProfileRow = Omit<PublicProfile, "supporter" | "profileColour"> & { profile_colour?: string | null };

function withBadge({ profile_colour, ...row }: ProfileRow, supporter: boolean): PublicProfile {
  return { ...row, supporter, profileColour: shownProfileColour(profile_colour, supporter) };
}

async function profileRow(supabase: SupabaseClient, username: string): Promise<ProfileRow | null> {
  const { data } = await supabase
    .from("profiles")
    .select("id, username, display_name, avatar_url, cover_url, bio, is_private, is_verified, created_at, profile_colour")
    .eq("username", username)
    .neq("id", ANONYMOUS_USER_ID)
    .maybeSingle();
  return (data as ProfileRow | null) ?? null;
}

/** Whether someone is an Ostracon+ supporter now (public; false if the check fails). */
export async function isSupporter(supabase: SupabaseClient, id: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_supporter", { p_id: id });
  return !error && data === true;
}

/** Which of these people are supporters now (supporter_ids(), up to 200 at a time). */
export async function supporterIds(supabase: SupabaseClient, ids: readonly string[]): Promise<Set<string>> {
  const unique = [...new Set(ids)];
  const out = new Set<string>();
  for (let i = 0; i < unique.length; i += 200) {
    const { data, error } = await supabase.rpc("supporter_ids", { p_ids: unique.slice(i, i + 200) });
    if (error || !Array.isArray(data)) continue;
    for (const row of data as unknown[]) {
      // A set-returning function comes back as rows ({ supporter_ids: id }) or plain ids.
      const id = typeof row === "string" ? row : row && typeof row === "object" ? Object.values(row as Record<string, unknown>)[0] : null;
      if (typeof id === "string") out.add(id);
    }
  }
  return out;
}

export async function relationship(supabase: SupabaseClient, viewerId: string, targetId: string): Promise<Relationship> {
  const [following, followsYou, blocked, muted, counts] = await Promise.all([
    supabase.from("follows").select("follower_id").eq("follower_id", viewerId).eq("following_id", targetId).maybeSingle(),
    supabase.from("follows").select("follower_id").eq("follower_id", targetId).eq("following_id", viewerId).maybeSingle(),
    supabase.from("blocked_users").select("blocker_id").eq("blocker_id", viewerId).eq("blocked_id", targetId).maybeSingle(),
    supabase.from("muted_users").select("muter_id").eq("muter_id", viewerId).eq("muted_id", targetId).maybeSingle(),
    // Who follows whom isn't readable directly (migration 032).
    supabase.rpc("follow_counts", { p_user_id: targetId }),
  ]);
  const totals = ((counts.data ?? []) as { followers: number; following: number }[])[0];
  return {
    following: !!following.data,
    followsYou: !!followsYou.data,
    blocked: !!blocked.data,
    muted: !!muted.data,
    followers: totals?.followers ?? 0,
    followingCount: totals?.following ?? 0,
  };
}

/**
 * Published, non-anonymous posts by someone (anonymous posts don't show on
 * profiles). Your own profile (`own`) also keeps the anonymous ones whose
 * community was deleted: the database lets only their writer read those
 * (migration 037), so every archived row that comes back is yours.
 */
export async function profilePostIds(supabase: SupabaseClient, userId: string, page: number, own = false, size = 20): Promise<string[]> {
  const posts = supabase.from("fragments").select("id");
  const { data } = await (own
    ? posts.or(`user_id.eq.${userId},and(is_anonymous.eq.true,visibility.eq.${ARCHIVED_VISIBILITY})`)
    : posts.eq("user_id", userId)
  )
    .eq("is_draft", false)
    .is("deleted_at", null)
    .not("published_at", "is", null)
    .order("published_at", { ascending: false })
    .range(page * size, page * size + size - 1);
  return ((data ?? []) as { id: string }[]).map((r) => r.id);
}

export type PersonRow = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  is_verified?: boolean | null;
  profile_colour?: string | null;
};

/**
 * Followers or following, with whether you follow each and each follows you:
 * follow_people(), as the signed-in account. Nothing across a block.
 */
export async function followList(
  supabase: SupabaseClient,
  userId: string,
  which: "followers" | "following",
): Promise<(PersonRow & { iFollow: boolean; followsMe: boolean; supporter: boolean; profileColour: ProfileColourId | null })[]> {
  const { data, error } = await supabase.rpc("follow_people", { p_user_id: userId, p_which: which, p_limit: FOLLOW_LIST_LIMIT });
  if (error) throw error;
  const edges = (data ?? []) as { user_id: string; viewer_follows: boolean; follows_viewer: boolean }[];
  if (!edges.length) return [];
  const ids = edges.map((e) => e.user_id);
  const [people, supporters] = await Promise.all([
    supabase.from("profiles").select("id, username, display_name, avatar_url, bio, is_verified, profile_colour").in("id", ids),
    supporterIds(supabase, ids),
  ]);
  const byId = new Map(((people.data ?? []) as PersonRow[]).map((p) => [p.id, p]));
  return edges.flatMap((e) => {
    const p = byId.get(e.user_id);
    if (!p) return [];
    const supporter = supporters.has(p.id);
    return [{ ...p, iFollow: e.viewer_follows, followsMe: e.follows_viewer, supporter, profileColour: shownProfileColour(p.profile_colour, supporter) }];
  });
}

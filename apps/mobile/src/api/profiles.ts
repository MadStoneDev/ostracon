import type { SupabaseClient } from "@supabase/supabase-js";
import { ANONYMOUS_USER_ID } from "@ostracon/shared/anonymous";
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
  return { ...profile, supporter: await isSupporter(supabase, profile.id) };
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
  return { profile: { ...row, supporter }, rel };
}

async function profileRow(supabase: SupabaseClient, username: string): Promise<PublicProfile | null> {
  const { data } = await supabase
    .from("profiles")
    .select("id, username, display_name, avatar_url, cover_url, bio, is_private, is_verified, created_at")
    .eq("username", username)
    .neq("id", ANONYMOUS_USER_ID)
    .maybeSingle();
  return (data as PublicProfile | null) ?? null;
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
  const [following, followsYou, blocked, muted, followers, followingCount] = await Promise.all([
    supabase.from("follows").select("follower_id").eq("follower_id", viewerId).eq("following_id", targetId).maybeSingle(),
    supabase.from("follows").select("follower_id").eq("follower_id", targetId).eq("following_id", viewerId).maybeSingle(),
    supabase.from("blocked_users").select("blocker_id").eq("blocker_id", viewerId).eq("blocked_id", targetId).maybeSingle(),
    supabase.from("muted_users").select("muter_id").eq("muter_id", viewerId).eq("muted_id", targetId).maybeSingle(),
    supabase.from("follows").select("follower_id", { count: "exact", head: true }).eq("following_id", targetId),
    supabase.from("follows").select("following_id", { count: "exact", head: true }).eq("follower_id", targetId),
  ]);
  return {
    following: !!following.data,
    followsYou: !!followsYou.data,
    blocked: !!blocked.data,
    muted: !!muted.data,
    followers: followers.count ?? 0,
    followingCount: followingCount.count ?? 0,
  };
}

/** Published, non-anonymous posts by someone (anonymous posts never show on profiles). */
export async function profilePostIds(supabase: SupabaseClient, userId: string, page: number, size = 20): Promise<string[]> {
  const { data } = await supabase
    .from("fragments")
    .select("id")
    .eq("user_id", userId)
    .eq("is_draft", false)
    .is("deleted_at", null)
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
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
};

/** Followers or following, with whether the viewer follows each and each follows the viewer. */
export async function followList(
  supabase: SupabaseClient,
  userId: string,
  which: "followers" | "following",
  viewerId: string,
): Promise<(PersonRow & { iFollow: boolean; followsMe: boolean; supporter: boolean })[]> {
  const { data } =
    which === "followers"
      ? await supabase.from("follows").select("follower_id").eq("following_id", userId).order("created_at", { ascending: false }).limit(FOLLOW_LIST_LIMIT)
      : await supabase.from("follows").select("following_id").eq("follower_id", userId).order("created_at", { ascending: false }).limit(FOLLOW_LIST_LIMIT);
  const ids = ((data ?? []) as Record<string, string>[]).map((r) => (which === "followers" ? r.follower_id : r.following_id));
  if (!ids.length) return [];
  const [people, mine, theirs, supporters] = await Promise.all([
    supabase.from("profiles").select("id, username, display_name, avatar_url, bio, is_verified").in("id", ids),
    supabase.from("follows").select("following_id").eq("follower_id", viewerId).in("following_id", ids),
    supabase.from("follows").select("follower_id").eq("following_id", viewerId).in("follower_id", ids),
    supporterIds(supabase, ids),
  ]);
  const iFollow = new Set(((mine.data ?? []) as { following_id: string }[]).map((r) => r.following_id));
  const followsMe = new Set(((theirs.data ?? []) as { follower_id: string }[]).map((r) => r.follower_id));
  const byId = new Map(((people.data ?? []) as PersonRow[]).map((p) => [p.id, p]));
  return ids
    .map((id) => byId.get(id))
    .filter((p): p is PersonRow => !!p)
    .map((p) => ({ ...p, iFollow: iFollow.has(p.id), followsMe: followsMe.has(p.id), supporter: supporters.has(p.id) }));
}

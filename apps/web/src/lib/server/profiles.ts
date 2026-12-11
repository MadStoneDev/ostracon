import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/supabase/admin";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";
import { FOLLOW_LIST_LIMIT } from "@ostracon/shared/profile-copy";
import { reactedShown } from "@/lib/server/profile-tabs";

export { FOLLOW_LIST_LIMIT };

/**
 * Profiles, follower lists and the communities someone is in, read as the
 * viewer (row-level security), plus who's an Ostracon+ supporter (read with
 * the service role: subscriptions are private, the badge isn't). Server only.
 */

export type PersonSummary = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  is_verified: boolean;
  /** Ostracon+ (an active or past-due subscription). */
  supporter: boolean;
};

export type ProfileHeader = PersonSummary & {
  cover_url: string | null;
  created_at: string | null;
  isOwn: boolean;
  followersCount: number;
  followingCount: number;
  /** The viewer follows them. */
  following: boolean;
  /** They follow the viewer ("Follows you"). */
  followsYou: boolean;
  /** The viewer muted them. */
  muted: boolean;
  /** The viewer blocked them. */
  blocked: boolean;
  /**
   * Their Reacted tab shows to the viewer ("Show posts I've reacted to",
   * migration 024). Always true on your own profile.
   */
  reactedVisible: boolean;
};

const PERSON_COLUMNS = "id, username, display_name, avatar_url, bio, is_verified";

/** Which of these users are Ostracon+ supporters. */
export async function supporterIds(ids: string[]): Promise<Set<string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return new Set();
  const { data, error } = await createAdminClient()
    .from("subscriptions")
    .select("profile_id, current_period_end")
    .in("profile_id", unique)
    .in("status", ["active", "past_due"]);
  if (error) {
    console.error("[profiles] supporters:", error);
    return new Set();
  }
  const now = Date.now();
  return new Set(
    (data ?? [])
      .filter((s) => !s.current_period_end || Date.parse(s.current_period_end as string) > now)
      .map((s) => s.profile_id as string),
  );
}

function toPerson(row: Record<string, unknown>, supporters: Set<string>): PersonSummary {
  return {
    id: row.id as string,
    username: row.username as string,
    display_name: (row.display_name as string | null) ?? null,
    avatar_url: (row.avatar_url as string | null) ?? null,
    bio: (row.bio as string | null) ?? null,
    is_verified: !!row.is_verified,
    supporter: supporters.has(row.id as string),
  };
}

async function count(query: PromiseLike<{ count: number | null }>): Promise<number> {
  const { count: n } = await query;
  return n ?? 0;
}

/** A profile's header, or null (no such user, or the Anonymous placeholder). */
export async function getProfileHeader(
  supabase: SupabaseClient,
  viewerId: string | null,
  username: string,
): Promise<ProfileHeader | null> {
  const { data: row } = await supabase
    .from("profiles")
    .select(`${PERSON_COLUMNS}, cover_url, created_at`)
    .eq("username", username)
    .maybeSingle();
  if (!row || isAnonymousAuthor(row.id as string)) return null;
  const id = row.id as string;
  const isOwn = viewerId === id;

  const [followersCount, followingCount, following, followsYou, muted, blocked, supporters, reactedVisible] = await Promise.all([
    count(supabase.from("follows").select("follower_id", { count: "exact", head: true }).eq("following_id", id)),
    count(supabase.from("follows").select("following_id", { count: "exact", head: true }).eq("follower_id", id)),
    viewerId && !isOwn
      ? count(
          supabase
            .from("follows")
            .select("follower_id", { count: "exact", head: true })
            .eq("follower_id", viewerId)
            .eq("following_id", id),
        )
      : Promise.resolve(0),
    viewerId && !isOwn
      ? count(
          supabase
            .from("follows")
            .select("follower_id", { count: "exact", head: true })
            .eq("follower_id", id)
            .eq("following_id", viewerId),
        )
      : Promise.resolve(0),
    viewerId && !isOwn
      ? count(
          supabase
            .from("muted_users")
            .select("muted_id", { count: "exact", head: true })
            .eq("muter_id", viewerId)
            .eq("muted_id", id),
        )
      : Promise.resolve(0),
    viewerId && !isOwn
      ? count(
          supabase
            .from("blocked_users")
            .select("blocked_id", { count: "exact", head: true })
            .eq("blocker_id", viewerId)
            .eq("blocked_id", id),
        )
      : Promise.resolve(0),
    supporterIds([id]),
    isOwn || !viewerId ? Promise.resolve(isOwn) : reactedShown(supabase, id),
  ]);

  return {
    ...toPerson(row, supporters),
    cover_url: (row.cover_url as string | null) ?? null,
    created_at: (row.created_at as string | null) ?? null,
    isOwn,
    followersCount,
    followingCount,
    following: following > 0,
    followsYou: followsYou > 0,
    muted: muted > 0,
    blocked: blocked > 0,
    reactedVisible,
  };
}

export type FollowListPerson = PersonSummary & {
  /** The viewer follows them. */
  viewerFollows: boolean;
  /** They follow the viewer (the button says "Follow back"). */
  followsYou: boolean;
  isViewer: boolean;
};

/**
 * Someone's followers or the people they follow, newest first, with
 * whether the viewer follows each. People the viewer blocked are left out.
 */
export async function listFollowPeople(
  supabase: SupabaseClient,
  viewerId: string | null,
  userId: string,
  which: "followers" | "following",
): Promise<FollowListPerson[]> {
  const column = which === "followers" ? "follower_id" : "following_id";
  const other = which === "followers" ? "following_id" : "follower_id";
  const { data: edges } = await supabase
    .from("follows")
    .select(`${column}, created_at`)
    .eq(other, userId)
    .order("created_at", { ascending: false })
    .limit(FOLLOW_LIST_LIMIT);
  const ids = (edges ?? []).map((e) => (e as Record<string, string>)[column]).filter(Boolean);
  if (ids.length === 0) return [];

  const [{ data: rows }, { data: mine }, { data: theirs }, { data: blocked }, supporters] = await Promise.all([
    supabase.from("profiles").select(PERSON_COLUMNS).in("id", ids),
    viewerId
      ? supabase.from("follows").select("following_id").eq("follower_id", viewerId).in("following_id", ids)
      : Promise.resolve({ data: [] as { following_id: string }[] }),
    viewerId
      ? supabase.from("follows").select("follower_id").eq("following_id", viewerId).in("follower_id", ids)
      : Promise.resolve({ data: [] as { follower_id: string }[] }),
    viewerId
      ? supabase.from("blocked_users").select("blocked_id").eq("blocker_id", viewerId).in("blocked_id", ids)
      : Promise.resolve({ data: [] as { blocked_id: string }[] }),
    supporterIds(ids),
  ]);
  const followed = new Set((mine ?? []).map((r) => r.following_id as string));
  const followers = new Set((theirs ?? []).map((r) => r.follower_id as string));
  const hidden = new Set((blocked ?? []).map((r) => r.blocked_id as string));
  const byId = new Map((rows ?? []).map((r) => [r.id as string, r]));

  const people: FollowListPerson[] = [];
  for (const id of ids) {
    const row = byId.get(id);
    if (!row || hidden.has(id) || isAnonymousAuthor(id)) continue;
    people.push({
      ...toPerson(row, supporters),
      viewerFollows: followed.has(id),
      followsYou: followers.has(id),
      isViewer: id === viewerId,
    });
  }
  return people;
}

export type ProfileCommunity = {
  id: string;
  name: string;
  display_name: string;
  description: string | null;
  avatar_url: string | null;
  member_count: number | null;
  is_nsfw: boolean;
  role: string;
};

/**
 * The communities someone belongs to (the Communities tab). NSFW ones only
 * for viewers who've opted in, and always for the person themselves.
 */
export async function listUserCommunities(
  supabase: SupabaseClient,
  userId: string,
  opts: { includeNsfw: boolean },
): Promise<ProfileCommunity[]> {
  const { data: memberships } = await supabase
    .from("community_members")
    .select("community_id, role")
    .eq("user_id", userId)
    .limit(200);
  const ids = (memberships ?? []).map((m) => m.community_id as string);
  if (ids.length === 0) return [];
  const roles = new Map((memberships ?? []).map((m) => [m.community_id as string, m.role as string]));
  let query = supabase
    .from("communities")
    .select("id, name, display_name, description, avatar_url, member_count, is_nsfw")
    .in("id", ids)
    .order("member_count", { ascending: false });
  if (!opts.includeNsfw) query = query.or("is_nsfw.eq.false,is_nsfw.is.null");
  const { data } = await query;
  return (data ?? []).map((c) => ({
    id: c.id as string,
    name: c.name as string,
    display_name: (c.display_name as string) || (c.name as string),
    description: (c.description as string | null) ?? null,
    avatar_url: (c.avatar_url as string | null) ?? null,
    member_count: (c.member_count as number | null) ?? 0,
    is_nsfw: !!c.is_nsfw,
    role: roles.get(c.id as string) ?? "member",
  }));
}

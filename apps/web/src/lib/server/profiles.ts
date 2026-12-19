import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/supabase/admin";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";
import { FOLLOW_LIST_LIMIT } from "@ostracon/shared/profile-copy";
import { shownProfileColour, type ProfileColourId } from "@ostracon/shared/profile-colours";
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
  /** The colour they picked; null when they haven't, or their Ostracon+ ended. */
  profileColour: ProfileColourId | null;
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

const PERSON_COLUMNS = "id, username, display_name, avatar_url, bio, is_verified, profile_colour";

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
  const supporter = supporters.has(row.id as string);
  return {
    id: row.id as string,
    username: row.username as string,
    display_name: (row.display_name as string | null) ?? null,
    avatar_url: (row.avatar_url as string | null) ?? null,
    bio: (row.bio as string | null) ?? null,
    is_verified: !!row.is_verified,
    supporter,
    profileColour: shownProfileColour(row.profile_colour, supporter),
  };
}

async function count(query: PromiseLike<{ count: number | null }>): Promise<number> {
  const { count: n } = await query;
  return n ?? 0;
}

/**
 * How many people follow someone, and how many they follow. Who follows
 * whom isn't readable directly (migration 032), only through
 * follow_counts() and follow_people() (031), as the signed-in viewer.
 */
async function followCounts(supabase: SupabaseClient, userId: string): Promise<{ followers: number; following: number }> {
  const { data, error } = await supabase.rpc("follow_counts", { p_user_id: userId });
  if (error) console.error("[profiles] follow counts:", error);
  const row = (Array.isArray(data) ? data[0] : data) as { followers?: number; following?: number } | null;
  return { followers: row?.followers ?? 0, following: row?.following ?? 0 };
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

  const [follows, following, followsYou, muted, blocked, supporters, reactedVisible] = await Promise.all([
    followCounts(supabase, id),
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
    followersCount: follows.followers,
    followingCount: follows.following,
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
 * whether the viewer follows each. Nothing across a block either way, and
 * nobody the viewer has blocked or who blocked them (follow_people()).
 */
export async function listFollowPeople(
  supabase: SupabaseClient,
  viewerId: string | null,
  userId: string,
  which: "followers" | "following",
): Promise<FollowListPerson[]> {
  const { data, error } = await supabase.rpc("follow_people", {
    p_user_id: userId,
    p_which: which,
    p_limit: FOLLOW_LIST_LIMIT,
  });
  if (error) console.error("[profiles] follow list:", error);
  const edges = (data ?? []) as { user_id: string; viewer_follows: boolean; follows_viewer: boolean }[];
  if (edges.length === 0) return [];
  const ids = edges.map((e) => e.user_id);

  const [{ data: rows }, supporters] = await Promise.all([
    supabase.from("profiles").select(PERSON_COLUMNS).in("id", ids),
    supporterIds(ids),
  ]);
  const byId = new Map((rows ?? []).map((r) => [r.id as string, r]));

  const people: FollowListPerson[] = [];
  for (const { user_id: id, viewer_follows, follows_viewer } of edges) {
    const row = byId.get(id);
    if (!row || isAnonymousAuthor(id)) continue;
    people.push({
      ...toPerson(row, supporters),
      viewerFollows: viewer_follows,
      followsYou: follows_viewer,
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
  // Memberships aren't readable directly (migration 032).
  const { data: memberships, error } = await supabase.rpc("profile_community_roles", { p_user_id: userId });
  if (error) console.error("[profiles] communities:", error);
  const ids = ((memberships ?? []) as { community_id: string; role: string }[]).map((m) => m.community_id);
  if (ids.length === 0) return [];
  const roles = new Map(((memberships ?? []) as { community_id: string; role: string }[]).map((m) => [m.community_id, m.role]));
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

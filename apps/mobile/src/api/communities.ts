import type { SupabaseClient } from "@supabase/supabase-js";
import type { ConnectTab, ConnectTopic } from "@ostracon/shared/community-rules";
import type { Api } from "./http";

export type Community = {
  id: string;
  name: string;
  display_name: string | null;
  description: string | null;
  avatar_url: string | null;
  cover_url: string | null;
  is_nsfw: boolean | null;
  rules: unknown;
  join_type: string | null;
  member_count: number | null;
  created_by: string | null;
  created_at: string | null;
  post_permission: string | null;
  category: string | null;
};

export const COMMUNITY_COLUMNS =
  "id, name, display_name, description, avatar_url, cover_url, is_nsfw, rules, join_type, member_count, created_by, created_at, post_permission, category";

/**
 * Connect's list (api.md › Communities): Joined (yours, newest first) or
 * Discover (most members first, one topic or all). NSFW communities only
 * with the opt-in.
 */
export async function listCommunities(
  supabase: SupabaseClient,
  viewerId: string,
  tab: ConnectTab,
  topic: ConnectTopic,
  showNsfw: boolean,
): Promise<Community[]> {
  if (tab === "joined") {
    const { data } = await supabase
      .from("community_members")
      .select(`communities:community_id(${COMMUNITY_COLUMNS})`)
      .eq("user_id", viewerId)
      .order("joined_at", { ascending: false });
    return ((data ?? []) as { communities: unknown }[])
      .map((r) => (Array.isArray(r.communities) ? r.communities[0] : r.communities) as Community | null)
      .filter((c): c is Community => !!c);
  }
  let q = supabase.from("communities").select(COMMUNITY_COLUMNS);
  if (!showNsfw) q = q.eq("is_nsfw", false);
  if (topic) q = q.eq("category", topic);
  const { data } = await q.order("member_count", { ascending: false }).limit(60);
  return (data ?? []) as Community[];
}

/** One community on someone's profile (GET /api/users/:handle/communities). */
export type ProfileCommunity = {
  id: string;
  name: string;
  displayName: string;
  description: string | null;
  avatarUrl: string | null;
  memberCount: number;
  isNsfw: boolean;
  role: string;
};

/** The communities someone is in, as you're allowed to see them (docs/api.md › Profiles). */
export async function userCommunities(api: Api, handle: string): Promise<ProfileCommunity[]> {
  const r = await api.get<{ communities: ProfileCommunity[] }>(`/api/users/${encodeURIComponent(handle)}/communities`);
  return r.communities;
}

export async function communityByName(supabase: SupabaseClient, name: string): Promise<Community | null> {
  const { data } = await supabase.from("communities").select(COMMUNITY_COLUMNS).eq("name", name).maybeSingle();
  return (data as Community | null) ?? null;
}

export type Membership = { status: "member" | "requested" | "none"; role: string | null };

export async function membership(supabase: SupabaseClient, communityId: string, viewerId: string): Promise<Membership> {
  const [member, request] = await Promise.all([
    supabase.from("community_members").select("role").eq("community_id", communityId).eq("user_id", viewerId).maybeSingle(),
    supabase
      .from("community_join_requests")
      .select("status")
      .eq("community_id", communityId)
      .eq("user_id", viewerId)
      .eq("status", "pending")
      .maybeSingle(),
  ]);
  if (member.data) return { status: "member", role: (member.data as { role: string | null }).role };
  if (request.data) return { status: "requested", role: null };
  return { status: "none", role: null };
}

export async function moderators(supabase: SupabaseClient, communityId: string) {
  const { data } = await supabase
    .from("community_members")
    .select("role, profiles:user_id(id, username, display_name, avatar_url)")
    .eq("community_id", communityId)
    .in("role", ["admin", "moderator"]);
  return ((data ?? []) as { role: string; profiles: unknown }[])
    .map((r) => ({ role: r.role, profile: (Array.isArray(r.profiles) ? r.profiles[0] : r.profiles) as { id: string; username: string; display_name: string | null; avatar_url: string | null } | null }))
    .filter((r) => !!r.profile);
}

export async function communityPostIds(supabase: SupabaseClient, communityId: string, page: number, size = 20): Promise<string[]> {
  const { data } = await supabase
    .from("fragments")
    .select("id")
    .eq("community_id", communityId)
    .eq("is_draft", false)
    .is("deleted_at", null)
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .order("published_at", { ascending: false })
    .range(page * size, page * size + size - 1);
  return ((data ?? []) as { id: string }[]).map((r) => r.id);
}

/** Join an open community or ask to join (POST /api/communities/:name/join). */
export const communitiesApi = {
  join: (api: Api, name: string) => api.post<{ status: "joined" | "requested" }>(`/api/communities/${encodeURIComponent(name)}/join`),
  leave: (api: Api, name: string) => api.del<{ status: "none" }>(`/api/communities/${encodeURIComponent(name)}/join`),
};

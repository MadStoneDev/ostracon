import type { SupabaseClient } from "@supabase/supabase-js";
import { canManageCommunity, type CommunityAnalytics, type CommunityReport, type CommunityReportKind, type CommunityRole, type EditableRule } from "@ostracon/shared/community-admin";
import type { Community } from "./communities";
import type { Api } from "./http";

/**
 * Starting and running a community (docs/api.md › Communities, F.28): the
 * same routes and rules as the website's "Start a community", settings,
 * moderation queue and analytics.
 */
const base = (name: string) => `/api/communities/${encodeURIComponent(name)}`;

export type NewCommunity = {
  name: string;
  displayName: string;
  description: string;
  category: string | null;
  joinType: string;
  rules: EditableRule[];
  avatarUrl: string | null;
  coverUrl: string | null;
};

export type CommunityChanges = Partial<{
  display_name: string;
  description: string;
  category: string | null;
  join_type: string;
  post_permission: string;
  rules: EditableRule[];
  avatar_url: string | null;
  cover_url: string | null;
  is_nsfw: boolean;
}>;

export const communityAdmin = {
  create: (api: Api, body: NewCommunity) => api.post<Community>("/api/communities", body),
  update: (api: Api, name: string, changes: CommunityChanges) => api.patch<Community>(base(name), changes),
  remove: (api: Api, name: string) => api.del<{ success: true }>(base(name)),

  reports: (api: Api, name: string) =>
    api.get<{ community: { id: string; name: string; displayName: string }; reports: CommunityReport[] }>(`${base(name)}/reports`),
  resolve: (api: Api, name: string, kind: CommunityReportKind, id: string, note?: string) =>
    api.post<{ resolved: true }>(`${base(name)}/reports/${kind}/${id}/resolve`, note ? { note } : {}),
  removePost: (api: Api, name: string, postId: string) => api.post<{ removed: true; resolved: number }>(`${base(name)}/posts/${postId}/remove`),
  removeComment: (api: Api, name: string, commentId: string) =>
    api.post<{ removed: true; resolved: number }>(`${base(name)}/comments/${commentId}/remove`),
  analytics: (api: Api, name: string) =>
    api.get<{ community: { id: string; name: string; displayName: string }; analytics: CommunityAnalytics }>(`${base(name)}/analytics`),

  answerRequest: (api: Api, name: string, userId: string, approve: boolean) =>
    api.post<{ status: "approved" | "rejected" }>(`${base(name)}/requests/${userId}`, { approve }),
  setRole: (api: Api, name: string, userId: string, role: CommunityRole) => api.patch(`${base(name)}/members/${userId}`, { role }),
  removeMember: (api: Api, name: string, userId: string) => api.del(`${base(name)}/members/${userId}`),
  ban: (api: Api, name: string, userId: string, reason: string) => api.post(`${base(name)}/bans/${userId}`, { reason: reason.trim() || null }),
  unban: (api: Api, name: string, userId: string) => api.del(`${base(name)}/bans/${userId}`),
  transfer: (api: Api, name: string, newOwnerId: string) => api.post(`${base(name)}/transfer-ownership`, { newOwnerId }),
};

export type Person = { id: string; username: string; display_name: string | null; avatar_url: string | null };
export type MemberRow = { userId: string; role: string; joinedAt: string | null; profile: Person | null };
export type RequestRow = { userId: string; createdAt: string | null; profile: (Person & { bio: string | null }) | null };
export type BanRow = { userId: string; bannedAt: string | null; reason: string | null; profile: Person | null };

const one = <T,>(v: unknown): T | null => ((Array.isArray(v) ? v[0] : v) as T | null) ?? null;

/** Members, people waiting to join and bans, read as the website's settings page reads them (row-level security). */
export async function communityPeople(supabase: SupabaseClient, communityId: string) {
  const [members, requests, bans] = await Promise.all([
    supabase
      .from("community_members")
      .select("user_id, role, joined_at, profiles:user_id(id, username, display_name, avatar_url)")
      .eq("community_id", communityId)
      .order("joined_at", { ascending: true }),
    supabase
      .from("community_join_requests")
      .select("user_id, created_at, profiles:user_id(id, username, display_name, avatar_url, bio)")
      .eq("community_id", communityId)
      .eq("status", "pending")
      .order("created_at", { ascending: true }),
    supabase
      .from("community_bans")
      .select("user_id, banned_at, reason, profiles:user_id(id, username, display_name, avatar_url)")
      .eq("community_id", communityId)
      .order("banned_at", { ascending: false }),
  ]);
  type Raw = Record<string, unknown>;
  return {
    members: ((members.data ?? []) as Raw[]).map<MemberRow>((r) => ({
      userId: r.user_id as string,
      role: (r.role as string) ?? "member",
      joinedAt: (r.joined_at as string) ?? null,
      profile: one<Person>(r.profiles),
    })),
    requests: ((requests.data ?? []) as Raw[]).map<RequestRow>((r) => ({
      userId: r.user_id as string,
      createdAt: (r.created_at as string) ?? null,
      profile: one<Person & { bio: string | null }>(r.profiles),
    })),
    bans: ((bans.data ?? []) as Raw[]).map<BanRow>((r) => ({
      userId: r.user_id as string,
      bannedAt: (r.banned_at as string) ?? null,
      reason: (r.reason as string) ?? null,
      profile: one<Person>(r.profiles),
    })),
  };
}

/** The communities you run (owner, admin or moderator): the post and comment menus offer "Remove". */
export async function moderatedCommunities(supabase: SupabaseClient, viewerId: string): Promise<Map<string, string>> {
  const [roles, owned] = await Promise.all([
    supabase
      .from("community_members")
      .select("community_id, communities:community_id(name)")
      .eq("user_id", viewerId)
      .in("role", ["admin", "moderator"]),
    supabase.from("communities").select("id, name").eq("created_by", viewerId),
  ]);
  const map = new Map<string, string>();
  for (const r of (roles.data ?? []) as { community_id: string; communities: unknown }[]) {
    const c = one<{ name: string }>(r.communities);
    if (c) map.set(r.community_id, c.name);
  }
  for (const c of (owned.data ?? []) as { id: string; name: string }[]) map.set(c.id, c.name);
  return map;
}

/** You own, admin or moderate this community (the routes check again). */
export async function canModerateCommunity(supabase: SupabaseClient, communityId: string, viewerId: string): Promise<boolean> {
  const [{ data: member }, { data: community }] = await Promise.all([
    supabase.from("community_members").select("role").eq("community_id", communityId).eq("user_id", viewerId).maybeSingle(),
    supabase.from("communities").select("created_by").eq("id", communityId).maybeSingle(),
  ]);
  return canManageCommunity({
    viewerId,
    role: (member as { role: string | null } | null)?.role,
    ownerId: (community as { created_by: string | null } | null)?.created_by,
  });
}

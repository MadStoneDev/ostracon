import { createAdminClient } from "@/utils/supabase/admin";
import { failure, type WriteFailure } from "@/lib/server/write-auth";
import { anonymousAuthors, anonymousCommentAuthors } from "@/lib/server/post-owner";
import { managedCommunity, type CommunityCaller } from "@/lib/server/communities";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";
import { personName } from "@ostracon/shared/display-name";
import { reactionSetFor } from "@ostracon/shared/reactions";
import {
  communityReportTitle,
  engagementRate,
  sortCommunityReports,
  topContributors,
  type CommunityAnalytics,
  type CommunityReport,
  type CommunityReportKind,
} from "@ostracon/shared/community-admin";

/**
 * A community's own moderation (F.28): its reports queue, resolving them,
 * removing posts and comments in it, and its analytics. The website's
 * community pages and the app call the same code (server actions and
 * /api/communities/:name/{reports,posts,comments,analytics}). Owners,
 * admins and moderators of that community only; the writes use the service
 * role after the check (moderation tables and other people's posts are
 * closed to clients since migration 006), and each is in the audit log.
 * Server only.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOTE_MAX = 1000;

/**
 * The audit log row (moderation_audit_log, as staff actions write it with
 * logAdminAction in src/utils/admin.ts). A failure is logged, never fatal.
 */
async function logAdminAction(
  actorId: string,
  entry: { action: string; targetType: string; targetId: string; reason?: string | null; metadata?: Record<string, unknown> },
): Promise<void> {
  const { error } = await createAdminClient().from("moderation_audit_log").insert({
    actor_id: actorId,
    action: entry.action,
    target_type: entry.targetType,
    target_id: entry.targetId,
    reason: entry.reason ?? null,
    metadata: entry.metadata ?? {},
  });
  if (error) console.error("[community-moderation] audit log failed:", error);
}

function cleanNote(note: unknown): string | null {
  return typeof note === "string" ? note.trim().slice(0, NOTE_MAX) || null : null;
}

/** Pending reports about posts and comments in the community, newest first. */
export async function listCommunityReports(
  ctx: CommunityCaller,
  name: unknown,
): Promise<{ success: true; community: { id: string; name: string; displayName: string }; reports: CommunityReport[] } | WriteFailure> {
  const access = await managedCommunity(ctx, name);
  if ("success" in access) return access;
  const c = access.community;
  // Read with the service role after the check (the owner may not be a member row).
  const admin = createAdminClient();
  const [auto, flags] = await Promise.all([
    admin
      .from("posts_moderation")
      .select("id, post_id, comment_id, reason, risk_level, created_at")
      .eq("community_id", c.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(50),
    admin
      .from("fragment_flags")
      .select("id, fragment_id, reason, details, created_at")
      .eq("community_id", c.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  type Auto = { id: string; post_id: string; comment_id: string | null; reason: string; risk_level: string | null; created_at: string | null };
  type Flag = { id: string; fragment_id: string; reason: string; details: string | null; created_at: string | null };
  const reports: CommunityReport[] = [
    ...((auto.data ?? []) as Auto[]).map((r) => ({
      kind: "auto" as const,
      id: r.id,
      postId: r.post_id,
      commentId: r.comment_id ?? null,
      title: communityReportTitle("auto", r.risk_level, !!r.comment_id),
      reason: r.reason,
      details: null,
      createdAt: r.created_at,
    })),
    ...((flags.data ?? []) as Flag[]).map((r) => ({
      kind: "post" as const,
      id: r.id,
      postId: r.fragment_id,
      commentId: null,
      title: communityReportTitle("post", null, false),
      reason: r.reason,
      details: r.details,
      createdAt: r.created_at,
    })),
  ];
  return {
    success: true,
    community: { id: c.id, name: c.name, displayName: c.display_name },
    reports: sortCommunityReports(reports),
  };
}

const REPORT_TABLE: Record<CommunityReportKind, "posts_moderation" | "fragment_flags"> = {
  auto: "posts_moderation",
  post: "fragment_flags",
};

/** Close one of the community's reports, with an optional note. */
export async function resolveCommunityReport(
  ctx: CommunityCaller,
  name: unknown,
  kind: CommunityReportKind,
  reportId: unknown,
  note?: unknown,
): Promise<{ success: true } | WriteFailure> {
  const access = await managedCommunity(ctx, name);
  if ("success" in access) return access;
  if (typeof reportId !== "string" || !UUID_RE.test(reportId)) return failure("Report not found", 404);
  const table = REPORT_TABLE[kind];
  const admin = createAdminClient();
  const { data: row } = await admin.from(table).select("id, community_id, status").eq("id", reportId).maybeSingle();
  const r = row as { community_id: string | null; status: string | null } | null;
  if (!r || r.community_id !== access.community.id) return failure("Report not found", 404);
  if (r.status !== "pending") return failure("That report is already closed", 409);
  const text = cleanNote(note);
  const { error } = await admin
    .from(table)
    .update({ status: "resolved", resolved_at: new Date().toISOString(), resolved_by: ctx.userId, admin_notes: text })
    .eq("id", reportId)
    .eq("community_id", access.community.id);
  if (error) {
    console.error("[community-moderation] resolve failed:", error);
    return failure("Couldn't resolve that report", 500);
  }
  await logAdminAction(ctx.userId, {
    action: `community_report.resolve.${kind}`,
    targetType: "report",
    targetId: reportId,
    reason: text,
    metadata: { community_id: access.community.id },
  });
  return { success: true };
}

/** Tell the author (the real one, for anonymous posts) that moderators acted. */
async function notifyAuthor(authorId: string | null) {
  if (!authorId) return;
  // create_notification() lets only site staff send this type, so the
  // server writes it after its own check.
  const { error } = await createAdminClient().from("notifications").insert({ user_id: authorId, type: "moderation_action" });
  if (error) console.error("[community-moderation] notification failed:", error);
}

/** Take down a post in the community. Its pending reports there are closed. */
export async function removeCommunityPost(
  ctx: CommunityCaller,
  name: unknown,
  postId: unknown,
  reason?: unknown,
): Promise<{ success: true; resolved: number } | WriteFailure> {
  const access = await managedCommunity(ctx, name);
  if ("success" in access) return access;
  if (typeof postId !== "string" || !UUID_RE.test(postId)) return failure("Post not found", 404);
  const admin = createAdminClient();
  const { data: post } = await admin
    .from("fragments")
    .select("id, user_id, community_id, deleted_at")
    .eq("id", postId)
    .maybeSingle();
  const p = post as { user_id: string; community_id: string | null; deleted_at: string | null } | null;
  if (!p || p.community_id !== access.community.id || p.deleted_at) return failure("Post not found", 404);

  const now = new Date().toISOString();
  const note = cleanNote(reason);
  const { error } = await admin.from("fragments").update({ deleted_at: now }).eq("id", postId);
  if (error) {
    console.error("[community-moderation] removing a post failed:", error);
    return failure("Couldn't remove that post", 500);
  }
  const resolved = { status: "resolved", resolved_at: now, resolved_by: ctx.userId, admin_notes: note };
  const [a, b] = await Promise.all([
    admin
      .from("posts_moderation")
      .update(resolved)
      .eq("post_id", postId)
      .eq("community_id", access.community.id)
      .eq("status", "pending")
      .select("id"),
    admin
      .from("fragment_flags")
      .update(resolved)
      .eq("fragment_id", postId)
      .eq("community_id", access.community.id)
      .eq("status", "pending")
      .select("id"),
  ]);
  const closed = (a.data?.length ?? 0) + (b.data?.length ?? 0);

  let authorId: string | null = p.user_id;
  if (isAnonymousAuthor(authorId)) authorId = (await anonymousAuthors([postId])).get(postId) ?? null;
  if (authorId !== ctx.userId) await notifyAuthor(authorId);
  await logAdminAction(ctx.userId, {
    action: "community.post.remove",
    targetType: "post",
    targetId: postId,
    reason: note,
    metadata: { community_id: access.community.id, author_id: authorId, reports_resolved: closed },
  });
  return { success: true, resolved: closed };
}

/** Take down a comment on a post in the community. */
export async function removeCommunityComment(
  ctx: CommunityCaller,
  name: unknown,
  commentId: unknown,
  reason?: unknown,
): Promise<{ success: true; resolved: number } | WriteFailure> {
  const access = await managedCommunity(ctx, name);
  if ("success" in access) return access;
  if (typeof commentId !== "string" || !UUID_RE.test(commentId)) return failure("Comment not found", 404);
  const admin = createAdminClient();
  const { data: comment } = await admin
    .from("fragment_comments")
    .select("id, user_id, fragment_id, deleted_at")
    .eq("id", commentId)
    .maybeSingle();
  const cm = comment as { user_id: string; fragment_id: string; deleted_at: string | null } | null;
  if (!cm || cm.deleted_at) return failure("Comment not found", 404);
  const { data: post } = await admin.from("fragments").select("community_id").eq("id", cm.fragment_id).maybeSingle();
  if ((post as { community_id: string | null } | null)?.community_id !== access.community.id) {
    return failure("Comment not found", 404);
  }

  const now = new Date().toISOString();
  const note = cleanNote(reason);
  const { error } = await admin.from("fragment_comments").update({ deleted_at: now }).eq("id", commentId);
  if (error) {
    console.error("[community-moderation] removing a comment failed:", error);
    return failure("Couldn't remove that comment", 500);
  }
  const { data: closedRows } = await admin
    .from("posts_moderation")
    .update({ status: "resolved", resolved_at: now, resolved_by: ctx.userId, admin_notes: note })
    .eq("comment_id", commentId)
    .eq("community_id", access.community.id)
    .eq("status", "pending")
    .select("id");
  const closed = closedRows?.length ?? 0;

  let authorId: string | null = cm.user_id;
  if (isAnonymousAuthor(authorId)) authorId = (await anonymousCommentAuthors([commentId])).get(commentId) ?? null;
  if (authorId !== ctx.userId) await notifyAuthor(authorId);
  await logAdminAction(ctx.userId, {
    action: "community.comment.remove",
    targetType: "comment",
    targetId: commentId,
    reason: note,
    metadata: { community_id: access.community.id, post_id: cm.fragment_id, author_id: authorId, reports_resolved: closed },
  });
  return { success: true, resolved: closed };
}

/** The numbers on the community's analytics page. */
export async function communityAnalytics(
  ctx: CommunityCaller,
  name: unknown,
): Promise<{ success: true; community: { id: string; name: string; displayName: string }; analytics: CommunityAnalytics } | WriteFailure> {
  const access = await managedCommunity(ctx, name);
  if ("success" in access) return access;
  const c = access.community;
  const supabase = ctx.supabase;
  const thirtyDaysAgo = new Date(Date.now() - 30 * 864e5).toISOString();

  const [postsRes, reactionsRes, commentsRes, recentMembersRes, postersRes] = await Promise.all([
    supabase
      .from("fragments")
      .select("id", { count: "exact", head: true })
      .eq("community_id", c.id)
      .eq("is_draft", false)
      .not("published_at", "is", null),
    supabase
      .from("fragment_reactions")
      .select("reaction_set, fragments!inner(community_id, post_type, is_nsfw)")
      .eq("fragments.community_id", c.id),
    supabase
      .from("fragment_comments")
      .select("fragment_id, fragments!inner(community_id)", { count: "exact", head: true })
      .eq("fragments.community_id", c.id),
    supabase
      .from("community_members")
      .select("user_id", { count: "exact", head: true })
      .eq("community_id", c.id)
      .gte("joined_at", thirtyDaysAgo),
    supabase
      .from("fragments")
      .select("user_id, profiles:user_id(username, display_name)")
      .eq("community_id", c.id)
      .eq("is_draft", false)
      .not("published_at", "is", null)
      .order("published_at", { ascending: false })
      .limit(100),
  ]);

  type ReactionRow = { reaction_set: string | null; fragments: unknown };
  // Only reactions in each post's current set count (migration 010).
  const reactions = ((reactionsRes.data ?? []) as ReactionRow[]).filter((r) => {
    const f = (Array.isArray(r.fragments) ? r.fragments[0] : r.fragments) as { post_type?: string | null; is_nsfw?: boolean | null } | null;
    return !!f && r.reaction_set === reactionSetFor({ postType: f.post_type, isNsfw: f.is_nsfw });
  }).length;

  type PosterRow = { user_id: string; profiles: unknown };
  const posters = ((postersRes.data ?? []) as PosterRow[])
    .filter((p) => !isAnonymousAuthor(p.user_id))
    .map((p) => {
      const profile = (Array.isArray(p.profiles) ? p.profiles[0] : p.profiles) as { username?: string; display_name?: string | null } | null;
      return {
        userId: p.user_id,
        username: profile?.username ?? null,
        name: profile?.username ? personName(profile.display_name ?? null, profile.username) : "unknown",
      };
    });

  const posts = postsRes.count ?? 0;
  const comments = commentsRes.count ?? 0;
  return {
    success: true,
    community: { id: c.id, name: c.name, displayName: c.display_name },
    analytics: {
      members: c.member_count ?? 0,
      newMembers30d: recentMembersRes.count ?? 0,
      posts,
      reactions,
      comments,
      engagementRate: engagementRate(posts, reactions, comments),
      topContributors: topContributors(posters),
    },
  };
}

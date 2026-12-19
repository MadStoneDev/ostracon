/* eslint-disable @typescript-eslint/no-explicit-any -- rows from untyped Supabase queries */
import { createAdminClient } from "@/utils/supabase/admin";
import { anonymousCommentLabel, isAnonymousAuthor } from "@ostracon/shared/anonymous";
import { communityRuleTitles } from "@/lib/site-rules";
import { anonymousAuthors } from "@/lib/server/post-owner";
import { htmlToPlainText } from "@/lib/content-safety";
import { currentSubscription, isStaffGrant, subscriberState, type SubscriberState } from "@/lib/admin/subscriber-state";

/**
 * Context for the admin item view and user lookup: the content, the thread or
 * conversation around it, and the user's history. Service role; callers must
 * have checked the viewer is staff. Server only.
 */

type Admin = ReturnType<typeof createAdminClient>;

export type PostContext = {
  id: string;
  title: string | null;
  text: string;
  authorId: string;
  authorUsername: string | null;
  createdAt: string | null;
  removed: boolean;
  isDraft: boolean;
  visibility: string | null;
  /** Published anonymously (authorId is the real author: staff only). */
  anonymous: boolean;
  contentWarning: string | null;
  community: { id: string; name: string; rules: string[] } | null;
};

export type ThreadComment = {
  id: string;
  text: string;
  userId: string;
  username: string | null;
  /** "Anonymous · author" (shown instead of username). */
  anonymousLabel: string | null;
  createdAt: string | null;
  removed: boolean;
  isTarget: boolean;
};

export type ConversationLine = {
  id: string;
  text: string | null;
  type: string | null;
  senderId: string | null;
  username: string | null;
  createdAt: string;
  deleted: boolean;
  isTarget: boolean;
};

async function names(admin: Admin, ids: (string | null | undefined)[]) {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  const map = new Map<string, string>();
  if (!unique.length) return map;
  const { data } = await admin.from("profiles").select("id, username").in("id", unique);
  for (const p of data ?? []) map.set(p.id as string, p.username as string);
  return map;
}

export async function loadPostContext(postId: string): Promise<PostContext | null> {
  const admin = createAdminClient();
  const { data: post } = await admin
    .from("fragments")
    .select(
      "id, user_id, title, content, created_at, deleted_at, is_draft, visibility, is_anonymous, content_warning, community_id, communities:community_id (id, name, rules)",
    )
    .eq("id", postId)
    .maybeSingle();
  if (!post) return null;
  // Anonymous: the real author, from fragment_authors (staff see it here only).
  const real = isAnonymousAuthor(post.user_id)
    ? (await anonymousAuthors([post.id])).get(post.id)
    : undefined;
  const authorId = real ?? post.user_id;
  const map = await names(admin, [authorId]);
  const c = (Array.isArray(post.communities) ? post.communities[0] : post.communities) as
    | { id: string; name: string; rules: unknown }
    | null
    | undefined;
  return {
    id: post.id,
    title: post.title || null,
    text: htmlToPlainText(post.content),
    authorId,
    authorUsername: map.get(authorId) ?? null,
    createdAt: post.created_at,
    removed: !!post.deleted_at,
    isDraft: !!post.is_draft,
    visibility: post.visibility ?? null,
    anonymous: !!real,
    contentWarning: post.content_warning ?? null,
    community: c ? { id: c.id, name: c.name, rules: communityRuleTitles(c.rules) } : null,
  };
}

/** The comment with up to three before and after it on the same post. */
export async function loadCommentThread(commentId: string): Promise<ThreadComment[]> {
  const admin = createAdminClient();
  const { data: target } = await admin
    .from("fragment_comments")
    .select("id, fragment_id, created_at")
    .eq("id", commentId)
    .maybeSingle();
  if (!target) return [];

  const cols = "id, user_id, content, created_at, deleted_at";
  const [{ data: before }, { data: self }, { data: after }] = await Promise.all([
    admin
      .from("fragment_comments")
      .select(cols)
      .eq("fragment_id", target.fragment_id)
      .lt("created_at", target.created_at)
      .order("created_at", { ascending: false })
      .limit(3),
    admin.from("fragment_comments").select(cols).eq("id", commentId),
    admin
      .from("fragment_comments")
      .select(cols)
      .eq("fragment_id", target.fragment_id)
      .gt("created_at", target.created_at)
      .order("created_at", { ascending: true })
      .limit(3),
  ]);
  const all = [...(before ?? []).reverse(), ...(self ?? []), ...(after ?? [])];
  const map = await names(admin, all.map((c) => c.user_id));
  return all.map((c) => ({
    id: c.id,
    text: htmlToPlainText(c.content),
    userId: c.user_id,
    username: map.get(c.user_id) ?? null,
    // The anonymous post's author: never named here, even to staff.
    anonymousLabel: anonymousCommentLabel(c.user_id),
    createdAt: c.created_at,
    removed: !!c.deleted_at,
    isTarget: c.id === commentId,
  }));
}

/**
 * Up to five messages either side of the reported one (by time), so staff
 * see what led up to it. Only for reported conversations.
 */
export async function loadConversationSnippet(
  conversationId: string,
  around: string | null,
  messageId: string | null,
): Promise<ConversationLine[]> {
  const admin = createAdminClient();
  const at = around ?? new Date().toISOString();
  const cols = "id, sender_id, content, message_type, created_at, is_deleted";
  const [{ data: before }, { data: after }] = await Promise.all([
    admin
      .from("messages")
      .select(cols)
      .eq("conversation_id", conversationId)
      .lte("created_at", at)
      .order("created_at", { ascending: false })
      .limit(6),
    admin
      .from("messages")
      .select(cols)
      .eq("conversation_id", conversationId)
      .gt("created_at", at)
      .order("created_at", { ascending: true })
      .limit(5),
  ]);
  const all = [...(before ?? []).reverse(), ...(after ?? [])];
  const map = await names(admin, all.map((m) => m.sender_id));
  return all.map((m) => ({
    id: m.id,
    text: m.content,
    type: m.message_type,
    senderId: m.sender_id,
    username: m.sender_id ? (map.get(m.sender_id) ?? null) : null,
    createdAt: m.created_at,
    deleted: !!m.is_deleted,
    isTarget: m.id === messageId,
  }));
}

export type UserHistory = {
  profile: {
    id: string;
    username: string;
    avatarUrl: string | null;
    status: string;
    suspendedUntil: string | null;
    createdAt: string | null;
    isAdmin: boolean;
    isModerator: boolean;
  };
  email: string | null;
  warnings: {
    id: string;
    reason: string;
    rule: string | null;
    note: string | null;
    createdAt: string;
    issuedBy: string | null;
    acknowledged: boolean;
  }[];
  /** Reports about this user (all kinds), open and closed. */
  reportsAgainst: { open: number; total: number };
  /** Reports this user has made. */
  reportsBy: { open: number; total: number };
  recentActions: { action: string; reason: string | null; createdAt: string; actor: string | null }[];
  subscription: {
    state: SubscriberState;
    status: string | null;
    packageName: string | null;
    periodEnd: string | null;
    /** Given by staff, not paid for. */
    granted: boolean;
  } | null;
  /** There's a live staff grant to remove (they may also pay). */
  hasGrant: boolean;
  /** Posts waiting to go up: held while they're suspended or banned. */
  scheduledPosts: number;
  recentPosts: {
    id: string;
    title: string | null;
    snippet: string;
    createdAt: string | null;
    removed: boolean;
    anonymous: boolean;
  }[];
};

async function countPair(
  admin: Admin,
  table: string,
  column: string,
  userId: string,
  openFilter: (q: any) => any,
): Promise<{ open: number; total: number }> {
  const [{ count: total }, { count: open }] = await Promise.all([
    admin.from(table).select("id", { count: "exact", head: true }).eq(column, userId),
    openFilter(admin.from(table).select("id", { count: "exact", head: true }).eq(column, userId)),
  ]);
  return { open: open ?? 0, total: total ?? 0 };
}

function sum(parts: { open: number; total: number }[]) {
  return parts.reduce((a, b) => ({ open: a.open + b.open, total: a.total + b.total }), { open: 0, total: 0 });
}

export async function loadUserHistory(userId: string): Promise<UserHistory | null> {
  const admin = createAdminClient();
  const { data: profile } = await admin.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (!profile) return null;

  const pending = (q: any) => q.eq("status", "pending");

  // Their anonymous posts count as theirs here (staff only).
  const { data: anonRows } = await admin
    .from("fragment_authors")
    .select("fragment_id")
    .eq("user_id", userId)
    .limit(1000);
  const anonIds = new Set((anonRows ?? []).map((r) => r.fragment_id as string));
  const ownPosts =
    anonIds.size > 0 ? `user_id.eq.${userId},id.in.(${[...anonIds].join(",")})` : `user_id.eq.${userId}`;

  const [
    authUser,
    { data: warnings },
    againstUser,
    againstProfile,
    againstMessages,
    againstImages,
    byFlags,
    byUser,
    byMessages,
    { data: actions },
    { data: subscriptions },
    { data: posts },
    { data: authoredPosts },
    { count: scheduledPosts },
  ] = await Promise.all([
    admin.auth.admin.getUserById(userId).catch(() => ({ data: { user: null } })),
    admin
      .from("user_warnings")
      .select("id, reason, rule, note, created_at, issued_by, acknowledged_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(20),
    countPair(admin, "user_reports", "reported_user_id", userId, pending),
    countPair(admin, "profiles_moderation", "reported_user_id", userId, pending),
    countPair(admin, "message_reports", "reported_user_id", userId, pending),
    countPair(admin, "images_moderation", "uploaded_by", userId, pending),
    countPair(admin, "fragment_flags", "reporter_id", userId, pending),
    countPair(admin, "user_reports", "reporter_id", userId, pending),
    countPair(admin, "message_reports", "reporter_id", userId, pending),
    admin
      .from("moderation_audit_log")
      .select("action, reason, created_at, actor_id")
      .eq("target_id", userId)
      .order("created_at", { ascending: false })
      .limit(15),
    admin
      .from("subscriptions")
      .select("status, cancel_at, cancelled_at, current_period_end, created_at, stripe_subscription_id, stripe_checkout_id, subscription_packages(display_name)")
      .eq("profile_id", userId)
      .order("created_at", { ascending: false })
      .limit(50),
    admin
      .from("fragments")
      .select("id, title, content, created_at, deleted_at")
      .or(ownPosts)
      .eq("is_draft", false)
      .order("created_at", { ascending: false })
      .limit(10),
    // Reports on their posts (flags and posts_moderation) count against them.
    admin.from("fragments").select("id").or(ownPosts).limit(2000),
    // (An anonymous one is still theirs until it goes up.)
    admin
      .from("fragments")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .not("scheduled_for", "is", null)
      .is("deleted_at", null),
  ]);

  const postIds = (authoredPosts ?? []).map((p) => p.id as string);
  let againstPosts = { open: 0, total: 0 };
  if (postIds.length) {
    const [{ count: fTotal }, { count: fOpen }, { count: mTotal }, { count: mOpen }] = await Promise.all([
      admin.from("fragment_flags").select("id", { count: "exact", head: true }).in("fragment_id", postIds),
      admin
        .from("fragment_flags")
        .select("id", { count: "exact", head: true })
        .in("fragment_id", postIds)
        .eq("status", "pending"),
      admin.from("posts_moderation").select("id", { count: "exact", head: true }).in("post_id", postIds),
      admin
        .from("posts_moderation")
        .select("id", { count: "exact", head: true })
        .in("post_id", postIds)
        .eq("status", "pending"),
    ]);
    againstPosts = { open: (fOpen ?? 0) + (mOpen ?? 0), total: (fTotal ?? 0) + (mTotal ?? 0) };
  }

  const actorNames = await names(admin, [
    ...(actions ?? []).map((a) => a.actor_id),
    ...(warnings ?? []).map((w) => w.issued_by),
  ]);

  const subRows = (subscriptions ?? []) as (Record<string, any> & { status: string | null })[];
  const sub = currentSubscription(subRows);
  const pkg = sub?.subscription_packages;
  const p = profile as Record<string, any>;

  return {
    profile: {
      id: p.id,
      username: p.username,
      avatarUrl: p.avatar_url ?? null,
      status: p.account_status ?? "active",
      suspendedUntil: p.suspended_until ?? null,
      createdAt: p.created_at ?? null,
      isAdmin: !!p.is_admin,
      isModerator: !!p.is_moderator,
    },
    email: (authUser as { data: { user: { email?: string } | null } }).data.user?.email ?? null,
    warnings: (warnings ?? []).map((w) => ({
      id: w.id,
      reason: w.reason,
      rule: w.rule ?? null,
      note: w.note ?? null,
      createdAt: w.created_at,
      issuedBy: w.issued_by ? (actorNames.get(w.issued_by) ?? null) : null,
      acknowledged: !!w.acknowledged_at,
    })),
    reportsAgainst: sum([againstUser, againstProfile, againstMessages, againstImages, againstPosts]),
    reportsBy: sum([byFlags, byUser, byMessages]),
    recentActions: (actions ?? []).map((a) => ({
      action: a.action,
      reason: a.reason,
      createdAt: a.created_at,
      actor: a.actor_id ? (actorNames.get(a.actor_id) ?? null) : null,
    })),
    subscription: sub
      ? {
          state: subscriberState(sub),
          status: sub.status ?? null,
          packageName: (Array.isArray(pkg) ? pkg[0]?.display_name : pkg?.display_name) ?? null,
          periodEnd: sub.current_period_end ?? null,
          granted: isStaffGrant(sub),
        }
      : null,
    hasGrant: subRows.some((r) => isStaffGrant(r) && ["active", "cancelling"].includes(subscriberState(r))),
    scheduledPosts: scheduledPosts ?? 0,
    recentPosts: (posts ?? []).map((post) => ({
      id: post.id,
      title: post.title || null,
      snippet: htmlToPlainText(post.content).slice(0, 160),
      createdAt: post.created_at,
      removed: !!post.deleted_at,
      anonymous: anonIds.has(post.id as string),
    })),
  };
}

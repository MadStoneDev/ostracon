/* eslint-disable @typescript-eslint/no-explicit-any -- rows from untyped Supabase queries */
import { createAdminClient } from "@/utils/supabase/admin";
import { MESSAGE_REPORT_REASONS } from "@ostracon/shared/message-rules";
import { postFlagReasonLabel } from "@ostracon/shared/reports";
import { htmlToPlainText } from "@/lib/content-safety";
import { anonymousAuthors, anonymousCommentAuthors } from "@/lib/server/post-owner";
import {
  clipText,
  compareQueueItems,
  isTopPriority,
  type QueueKind,
} from "@/lib/admin/queue-policy";

/**
 * The admin moderation queue: every open report, flag and repeat blocked-DM
 * sender as one list. Read with the service role; callers must have checked
 * the viewer is staff (requireAdminContext). Server only.
 */

export type PersonRef = { id: string | null; username: string | null };

export type QueueItem = {
  kind: QueueKind;
  id: string;
  key: string;
  top: boolean;
  createdAt: string | null;
  /** "Self-harm language in a comment". */
  title: string;
  /** Short chip: "Comment", "DM", "Keyword flag"... */
  label: string;
  /** Why it's here (reason label). */
  reason: string | null;
  /** Clipped plain-text of the content or the reporter's words. */
  snippet: string | null;
  /** The user the item is about (author, sender, reported user). */
  subject: PersonRef;
  /** The post was published anonymously (subject is the real author). */
  anonymousPost?: boolean;
  /** null: raised automatically. */
  reporter: PersonRef | null;
  /** What "Remove content" acts on, if anything. */
  content: { type: "post" | "comment" | "message"; id: string } | null;
  postId: string | null;
  conversationId: string | null;
  imageUrl: string | null;
  underage: boolean;
  /** Raw fields the item view uses. */
  raw: Record<string, unknown>;
};

const LIMIT = 200;

function messageReasonLabel(reason: string): string {
  return MESSAGE_REPORT_REASONS.find((r) => r.value === reason)?.label ?? reason;
}

type Admin = ReturnType<typeof createAdminClient>;

async function usernames(admin: Admin, ids: (string | null | undefined)[]) {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  const map = new Map<string, string>();
  if (unique.length === 0) return map;
  const { data } = await admin.from("profiles").select("id, username").in("id", unique);
  for (const p of data ?? []) map.set(p.id as string, p.username as string);
  return map;
}

function person(map: Map<string, string>, id: string | null | undefined): PersonRef {
  return { id: id ?? null, username: id ? (map.get(id) ?? null) : null };
}

type Rows = {
  auto: Record<string, any>[];
  post: Record<string, any>[];
  user: Record<string, any>[];
  profile: Record<string, any>[];
  message: Record<string, any>[];
  image: Record<string, any>[];
  community: Record<string, any>[];
  dmBlocks: Record<string, any>[];
};

/** Build queue items from raw rows (shared by the list and the item view). */
async function buildItems(admin: Admin, rows: Rows): Promise<QueueItem[]> {
  const postIds = [
    ...rows.auto.map((r) => r.post_id),
    ...rows.post.map((r) => r.fragment_id),
  ].filter(Boolean) as string[];
  const commentIds = rows.auto.map((r) => r.comment_id).filter(Boolean) as string[];

  const [{ data: posts }, { data: comments }] = await Promise.all([
    postIds.length
      ? admin
          .from("fragments")
          .select("id, user_id, title, content, is_anonymous")
          .in("id", [...new Set(postIds)])
      : Promise.resolve({ data: [] as Record<string, any>[] }),
    commentIds.length
      ? admin
          .from("fragment_comments")
          .select("id, user_id, content")
          .in("id", [...new Set(commentIds)])
      : Promise.resolve({ data: [] as Record<string, any>[] }),
  ]);
  // Anonymous posts: staff see the real author (fragment_authors).
  const realAuthors = await anonymousAuthors((posts ?? []).map((p) => p.id as string));
  for (const p of posts ?? []) {
    const real = realAuthors.get(p.id as string);
    if (real) p.user_id = real;
  }
  // "Anonymous · author" comments: the subject is the real author, so staff
  // can act on the account (the thread itself never names them).
  const realCommenters = await anonymousCommentAuthors((comments ?? []).map((c) => c.id as string));
  for (const c of comments ?? []) {
    const real = realCommenters.get(c.id as string);
    if (real) c.user_id = real;
  }
  const communityIds = [...new Set(rows.community.map((r) => r.community_id).filter(Boolean))] as string[];
  const { data: communities } = communityIds.length
    ? await admin.from("communities").select("id, name, display_name, created_by").in("id", communityIds)
    : { data: [] as Record<string, any>[] };
  const communityMap = new Map((communities ?? []).map((c) => [c.id as string, c]));

  const postMap = new Map((posts ?? []).map((p) => [p.id as string, p]));
  const commentMap = new Map((comments ?? []).map((c) => [c.id as string, c]));

  const names = await usernames(admin, [
    ...rows.auto.map((r) => r.reported_by),
    ...rows.post.map((r) => r.reporter_id),
    ...rows.user.flatMap((r) => [r.reporter_id, r.reported_user_id]),
    ...rows.profile.flatMap((r) => [r.reported_by, r.reported_user_id]),
    ...rows.message.flatMap((r) => [r.reporter_id, r.reported_user_id]),
    ...rows.image.flatMap((r) => [r.reported_by, r.uploaded_by]),
    ...rows.community.map((r) => r.reporter_id),
    ...(communities ?? []).map((c) => c.created_by),
    ...(posts ?? []).map((p) => p.user_id),
    ...(comments ?? []).map((c) => c.user_id),
  ]);

  const items: QueueItem[] = [];

  for (const r of rows.auto) {
    const post = postMap.get(r.post_id);
    const comment = r.comment_id ? commentMap.get(r.comment_id) : null;
    const isComment = !!r.comment_id;
    const automatic = !r.reported_by;
    const thing = isComment ? "comment" : "post";
    const top = isTopPriority({ reason: r.reason, riskLevel: r.risk_level });
    const title =
      r.reason === "self_harm"
        ? automatic
          ? `Self-harm language in a ${thing}`
          : `${isComment ? "Comment" : "Post"} reported as self-harm`
        : r.reason === "worried"
          ? `Someone is worried about this ${isComment ? "commenter" : "person"}`
          : automatic
            ? `Keyword flag on a ${thing}`
            : `${isComment ? "Comment" : "Post"} reported`;
    const authorId = (comment?.user_id ?? post?.user_id ?? null) as string | null;
    items.push({
      kind: "auto",
      id: r.id,
      key: `auto-${r.id}`,
      top,
      createdAt: r.created_at,
      title,
      label: automatic && !["self_harm"].includes(r.reason) ? "Keyword flag" : isComment ? "Comment" : "Post",
      reason:
        r.reason === "self_harm" || r.reason === "worried"
          ? postFlagReasonLabel(r.reason)
          : r.reason,
      snippet: clipText(
        isComment
          ? htmlToPlainText(comment?.content ?? "")
          : htmlToPlainText(`${post?.title ?? ""} ${post?.content ?? ""}`),
      ),
      subject: person(names, authorId),
      anonymousPost: isComment ? realCommenters.has(r.comment_id) : realAuthors.has(r.post_id),
      reporter: automatic ? null : person(names, r.reported_by),
      content: isComment
        ? { type: "comment", id: r.comment_id }
        : { type: "post", id: r.post_id },
      postId: r.post_id,
      conversationId: null,
      imageUrl: null,
      underage: false,
      raw: r,
    });
  }

  for (const r of rows.post) {
    const post = postMap.get(r.fragment_id);
    items.push({
      kind: "post",
      id: r.id,
      key: `post-${r.id}`,
      top: isTopPriority({ reason: r.reason }),
      createdAt: r.created_at,
      title:
        r.reason === "worried"
          ? "Someone is worried about this person"
          : r.reason === "self_harm"
            ? "Post reported as self-harm"
            : "Post reported",
      label: "Post",
      reason: postFlagReasonLabel(r.reason),
      snippet: clipText(r.details) ?? clipText(htmlToPlainText(`${post?.title ?? ""} ${post?.content ?? ""}`)),
      subject: person(names, post?.user_id ?? null),
      anonymousPost: realAuthors.has(r.fragment_id),
      reporter: person(names, r.reporter_id),
      content: { type: "post", id: r.fragment_id },
      postId: r.fragment_id,
      conversationId: null,
      imageUrl: null,
      underage: false,
      raw: r,
    });
  }

  for (const r of rows.user) {
    const underage = typeof r.reason === "string" && r.reason.startsWith("[UNDERAGE]");
    items.push({
      kind: "user",
      id: r.id,
      key: `user-${r.id}`,
      top: false,
      createdAt: r.created_at,
      title: underage ? "Underage report" : "User reported",
      label: "User",
      reason: r.reason,
      snippet: clipText(r.details),
      subject: person(names, r.reported_user_id),
      reporter: person(names, r.reporter_id),
      content: null,
      postId: null,
      conversationId: null,
      imageUrl: null,
      underage,
      raw: r,
    });
  }

  for (const r of rows.profile) {
    items.push({
      kind: "profile",
      id: r.id,
      key: `profile-${r.id}`,
      top: isTopPriority({ riskLevel: r.risk_level }),
      createdAt: r.created_at,
      title: "Profile reported",
      label: "User",
      reason: r.reason,
      snippet: null,
      subject: person(names, r.reported_user_id),
      reporter: r.reported_by ? person(names, r.reported_by) : null,
      content: null,
      postId: null,
      conversationId: null,
      imageUrl: null,
      underage: r.reason === "Underage user",
      raw: r,
    });
  }

  for (const r of rows.message) {
    const automatic = r.source === "auto";
    const selfHarm = r.reason === "self_harm";
    items.push({
      kind: "message",
      id: r.id,
      key: `message-${r.id}`,
      top: isTopPriority({ reason: r.reason, riskLevel: r.risk_level }),
      createdAt: r.created_at,
      title: selfHarm
        ? automatic
          ? "Self-harm language in a DM"
          : "DM reported as self-harm"
        : automatic
          ? "Keyword flag on a DM"
          : "DM reported",
      label: automatic && !selfHarm ? "Keyword flag" : "DM",
      reason: messageReasonLabel(r.reason),
      snippet: clipText(r.message_content) ?? clipText(r.details),
      subject: person(names, r.reported_user_id),
      reporter: automatic ? null : person(names, r.reporter_id),
      content: r.message_id ? { type: "message", id: r.message_id } : null,
      postId: null,
      conversationId: r.conversation_id,
      imageUrl: null,
      underage: r.reason === "underage",
      raw: r,
    });
  }

  for (const r of rows.image) {
    const automatic = !r.reported_by;
    items.push({
      kind: "image",
      id: r.id,
      key: `image-${r.id}`,
      top: isTopPriority({ riskLevel: r.risk_level }),
      createdAt: r.created_at,
      title: automatic ? `Image auto-flag · risk ${r.risk_level}` : "Image reported",
      label: "Image",
      reason: r.reason,
      snippet: null,
      subject: person(names, r.uploaded_by),
      reporter: automatic ? null : person(names, r.reported_by),
      content: null,
      postId: null,
      conversationId: null,
      imageUrl: r.image_url,
      underage: false,
      raw: r,
    });
  }

  for (const r of rows.community) {
    const c = communityMap.get(r.community_id);
    items.push({
      kind: "community",
      id: r.id,
      key: `community-${r.id}`,
      top: false,
      createdAt: r.created_at,
      title: `Community reported${c ? `: ${c.display_name || c.name}` : ""}`,
      label: "Community",
      reason: r.reason,
      snippet: clipText(r.details) ?? (c ? `/connect/${c.name}` : null),
      // The person the item is about: whoever created the community.
      subject: person(names, (c?.created_by as string | null) ?? null),
      reporter: person(names, r.reporter_id),
      content: null,
      postId: null,
      conversationId: null,
      imageUrl: null,
      underage: false,
      raw: { ...r, community_name: c?.name ?? null },
    });
  }

  for (const r of rows.dmBlocks) {
    const attempts = (r.attempts ?? []) as { category: string; created_at: string }[];
    const threats = attempts.filter((a) => a.category === "threat").length;
    const slurs = attempts.length - threats;
    // Age from the oldest unreviewed block.
    const oldest = attempts.reduce<string | null>(
      (min, a) => (!min || a.created_at < min ? a.created_at : min),
      (r.first_at as string | null) ?? null,
    );
    items.push({
      kind: "dm_blocks",
      id: r.sender_id,
      key: `dm_blocks-${r.sender_id}`,
      top: isTopPriority({ threats }),
      createdAt: oldest,
      title: `Repeated blocked DMs · ${r.peak_in_window} in 24 hours`,
      label: "Blocked DMs",
      reason:
        [
          threats > 0 ? `${threats} threat${threats === 1 ? "" : "s"}` : null,
          slurs > 0 ? `${slurs} slur${slurs === 1 ? "" : "s"}` : null,
        ]
          .filter(Boolean)
          .join(", ") + " not sent",
      snippet: null,
      subject: { id: r.sender_id, username: r.username ?? null },
      reporter: null,
      content: null,
      postId: null,
      conversationId: null,
      imageUrl: null,
      underage: false,
      raw: r,
    });
  }

  return items.sort(compareQueueItems);
}

/** Every open item, top priority first, then oldest first. */
export async function loadQueue(): Promise<QueueItem[]> {
  const admin = createAdminClient();
  const [auto, post, user, profile, message, image, community, dmBlocks] = await Promise.all([
    admin
      .from("posts_moderation")
      .select("id, post_id, comment_id, reason, risk_level, created_at, reported_by, admin_notes")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(LIMIT),
    admin
      .from("fragment_flags")
      .select("id, fragment_id, reporter_id, reason, details, created_at")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(LIMIT),
    admin
      .from("user_reports")
      .select("id, reporter_id, reported_user_id, reason, details, created_at")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(LIMIT),
    admin
      .from("profiles_moderation")
      .select("id, reported_user_id, reported_by, reason, risk_level, created_at")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(LIMIT),
    admin
      .from("message_reports")
      .select(
        "id, message_id, conversation_id, source, reason, details, message_content, message_type, media_url, message_created_at, risk_level, created_at, reporter_id, reported_user_id",
      )
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(LIMIT),
    admin
      .from("images_moderation")
      .select("id, image_url, uploaded_by, reported_by, reason, risk_level, created_at")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(LIMIT),
    admin
      .from("community_reports")
      .select("id, community_id, reporter_id, reason, details, created_at")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(LIMIT),
    // Senders with 3+ blocked DMs in 24 hours (migration 004).
    admin.rpc("get_repeat_blocked_dm_senders"),
  ]);

  for (const [name, res] of Object.entries({ auto, post, user, profile, message, image, community, dmBlocks })) {
    if (res.error) console.error(`[admin queue] ${name}:`, res.error);
  }

  return buildItems(admin, {
    auto: auto.data ?? [],
    post: post.data ?? [],
    user: user.data ?? [],
    profile: profile.data ?? [],
    message: message.data ?? [],
    image: image.data ?? [],
    community: community.data ?? [],
    dmBlocks: (dmBlocks.data as Record<string, any>[] | null) ?? [],
  });
}

/** One item, open or closed, with its status. null if not found. */
export async function loadQueueItem(
  kind: QueueKind,
  id: string,
): Promise<{ item: QueueItem; open: boolean; resolvedAt: string | null } | null> {
  const admin = createAdminClient();

  const fetchOne = async (table: string, columns: string) => {
    const { data } = await admin.from(table).select(columns).eq("id", id).maybeSingle();
    return data as Record<string, any> | null;
  };

  let row: Record<string, any> | null = null;
  const rows: Rows = { auto: [], post: [], user: [], profile: [], message: [], image: [], community: [], dmBlocks: [] };

  switch (kind) {
    case "auto":
      row = await fetchOne(
        "posts_moderation",
        "id, post_id, comment_id, reason, risk_level, created_at, reported_by, admin_notes, status, resolved_at",
      );
      if (row) rows.auto.push(row);
      break;
    case "post":
      row = await fetchOne(
        "fragment_flags",
        "id, fragment_id, reporter_id, reason, details, created_at, status, resolved_at",
      );
      if (row) rows.post.push(row);
      break;
    case "user":
      row = await fetchOne(
        "user_reports",
        "id, reporter_id, reported_user_id, reason, details, created_at, status, resolved_at",
      );
      if (row) rows.user.push(row);
      break;
    case "profile":
      row = await fetchOne(
        "profiles_moderation",
        "id, reported_user_id, reported_by, reason, risk_level, created_at, status, resolved_at",
      );
      if (row) rows.profile.push(row);
      break;
    case "message":
      row = await fetchOne(
        "message_reports",
        "id, message_id, conversation_id, source, reason, details, message_content, message_type, media_url, message_created_at, risk_level, created_at, reporter_id, reported_user_id, status, resolved_at",
      );
      if (row) rows.message.push(row);
      break;
    case "image":
      row = await fetchOne(
        "images_moderation",
        "id, image_url, uploaded_by, reported_by, reason, risk_level, created_at, status, resolved_at",
      );
      if (row) rows.image.push(row);
      break;
    case "community":
      row = await fetchOne(
        "community_reports",
        "id, community_id, reporter_id, reason, details, created_at, status, resolved_at",
      );
      if (row) rows.community.push(row);
      break;
    case "dm_blocks": {
      // A sender's blocked DMs: open ones, or the latest if all reviewed.
      const { data: attempts } = await admin
        .from("blocked_dm_attempts")
        .select("id, category, content, conversation_id, self_harm, created_at, reviewed_at")
        .eq("sender_id", id)
        .order("created_at", { ascending: false })
        .limit(50);
      if (!attempts || attempts.length === 0) return null;
      const open = attempts.filter((a) => !a.reviewed_at);
      const shown = open.length > 0 ? open : attempts.slice(0, 10);
      const { data: profile } = await admin.from("profiles").select("username").eq("id", id).maybeSingle();
      row = {
        sender_id: id,
        username: profile?.username ?? null,
        open_count: open.length,
        peak_in_window: open.length,
        first_at: shown[shown.length - 1]?.created_at ?? null,
        attempts: shown,
        status: open.length > 0 ? "pending" : "reviewed",
        resolved_at: open.length > 0 ? null : (attempts[0]?.reviewed_at ?? null),
      };
      rows.dmBlocks.push(row);
      break;
    }
  }

  if (!row) return null;
  const [item] = await buildItems(admin, rows);
  if (!item) return null;
  return { item, open: row.status === "pending", resolvedAt: row.resolved_at ?? null };
}

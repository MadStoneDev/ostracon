import { createAdminClient } from "@/utils/supabase/admin";
import { queuePushes, type PushEvent } from "@/lib/push/dispatch";
import { clip } from "@/lib/push/push-policy";
import { emailStaffPriorityAlert } from "@/lib/admin/alerts";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";
import { reactionNotificationText } from "@ostracon/shared/reactions";
import { isArchived } from "@ostracon/shared/post-rules";
import { personName } from "@ostracon/shared/display-name";
import { mutedFor } from "@/lib/server/muted-words";
import { scheduledUnpublishedPush, type UnpublishedReason } from "@/lib/scheduled-posts";
import {
  SCHEDULED_COMMUNITY_DELETED_TEXT,
  SCHEDULED_UNPUBLISHED_COMMUNITY_TEXT,
  SCHEDULED_UNPUBLISHED_SENSITIVE_TEXT,
  SCHEDULED_UNPUBLISHED_TEXT,
} from "@ostracon/shared/notifications";

/**
 * The pushes the app sends. Each looks up what it needs with the service role
 * and hands events to queuePushes(), which applies settings, mutes, blocks
 * and batching; replies skip anyone whose muted words they contain.
 * Call these inside after() so the user isn't kept waiting;
 * none of them throw.
 *
 * Push text never includes message content or post text that could be
 * sensitive on a lock screen; titles and usernames only.
 */

/** A chapter is pushed only within this long of going live. */
const CHAPTER_FRESH_MS = 24 * 60 * 60 * 1000;

async function usernameOf(userId: string): Promise<string> {
  const { data } = await createAdminClient()
    .from("profiles")
    .select("username, display_name")
    .eq("id", userId)
    .maybeSingle();
  return personName(data?.display_name, data?.username);
}

const UNPUBLISHED_TEXT: Record<UnpublishedReason | "community_deleted", string> = {
  quote: SCHEDULED_UNPUBLISHED_TEXT,
  community: SCHEDULED_UNPUBLISHED_COMMUNITY_TEXT,
  sensitive: SCHEDULED_UNPUBLISHED_SENSITIVE_TEXT,
  community_deleted: SCHEDULED_COMMUNITY_DELETED_TEXT,
};

/**
 * A scheduled post went back to drafts instead of going up: tell the
 * writer. No post text, only what happened.
 */
export async function pushScheduledUnpublished(writerId: string, postId: string, why: UnpublishedReason | "community_deleted") {
  try {
    await queuePushes([scheduledUnpublishedPush(writerId, postId, UNPUBLISHED_TEXT[why])]);
  } catch (error) {
    console.error("[push] scheduled unpublished:", error);
  }
}

/** A new DM: a message to accepted members, or a request to the recipient. */
export async function pushNewMessage(senderId: string, conversationId: string) {
  try {
    const admin = createAdminClient();
    const [{ data: conversation }, { data: members }, sender] = await Promise.all([
      admin
        .from("conversations")
        .select("is_group, is_accepted, title, initiated_by")
        .eq("id", conversationId)
        .maybeSingle(),
      admin
        .from("conversation_participants")
        .select("user_id, status")
        .eq("conversation_id", conversationId),
      usernameOf(senderId),
    ]);
    if (!conversation || !members) return;

    const url = `/messages/${conversationId}`;
    const events: PushEvent[] = [];
    for (const m of members) {
      if (m.user_id === senderId || m.status !== "accepted") continue;
      // A 1:1 the recipient hasn't accepted yet is a message request.
      const isRequest =
        !conversation.is_group &&
        !conversation.is_accepted &&
        conversation.initiated_by === senderId;
      events.push(
        isRequest
          ? {
              userId: m.user_id,
              category: "message_request",
              title: "Message request",
              body: `${sender} wants to message you`,
              url,
              tag: `conv:${conversationId}`,
              conversationId,
              actorId: senderId,
              // One request push per conversation.
              dedupeKey: `request:${conversationId}`,
            }
          : {
              userId: m.user_id,
              category: "message",
              title: conversation.is_group
                ? clip(conversation.title || "Group chat", 60)
                : sender,
              body: conversation.is_group
                ? `New message from ${sender}`
                : "New message",
              url,
              tag: `conv:${conversationId}`,
              conversationId,
              actorId: senderId,
            },
      );
    }
    await queuePushes(events);
  } catch (error) {
    console.error("[push] new message:", error);
  }
}

/**
 * People added to a group who haven't accepted yet: a group invite. With
 * `onlyUserId`, just that person (an invite into a group that already
 * exists, F.25).
 */
export async function pushGroupInvites(inviterId: string, conversationId: string, onlyUserId?: string) {
  try {
    const admin = createAdminClient();
    let pendingQuery = admin
      .from("conversation_participants")
      .select("user_id")
      .eq("conversation_id", conversationId)
      .eq("status", "pending");
    if (onlyUserId) pendingQuery = pendingQuery.eq("user_id", onlyUserId);
    const [{ data: conversation }, { data: pending }, inviter] = await Promise.all([
      admin.from("conversations").select("title").eq("id", conversationId).maybeSingle(),
      pendingQuery,
      usernameOf(inviterId),
    ]);
    if (!pending?.length) return;
    const group = clip(conversation?.title || "a group chat", 60);
    await queuePushes(
      pending.map((p) => ({
        userId: p.user_id,
        category: "message_request" as const,
        title: "Group invite",
        body: `${inviter} added you to ${group}`,
        url: `/messages/${conversationId}`,
        tag: `conv:${conversationId}`,
        conversationId,
        actorId: inviterId,
        // A later invite (after leaving) is a new one.
        dedupeKey: onlyUserId ? `invite:${conversationId}:${Date.now()}` : `invite:${conversationId}`,
      })),
    );
  } catch (error) {
    console.error("[push] group invites:", error);
  }
}

/** Someone commented on your post. */
export async function pushReply(
  commenterId: string,
  fragmentId: string,
  commentId: string | null,
) {
  try {
    const admin = createAdminClient();
    const [{ data: post }, commenter] = await Promise.all([
      admin
        .from("fragments")
        .select("user_id, title")
        .eq("id", fragmentId)
        .maybeSingle(),
      usernameOf(commenterId),
    ]);
    if (!post) return;
    // Anonymous post: the real author (the placeholder has no devices).
    let authorId = post.user_id as string;
    if (isAnonymousAuthor(authorId)) {
      const { data: author } = await admin
        .from("fragment_authors")
        .select("user_id")
        .eq("fragment_id", fragmentId)
        .maybeSingle();
      if (!author || author.user_id === commenterId) return;
      authorId = author.user_id as string;
    }
    // The author muted words in this comment (migration 023).
    if (commentId && (await mutedFor(authorId, fragmentId, commentId))) return;
    await queuePushes([
      {
        userId: authorId,
        category: "reply",
        title: `${commenter} replied to your post`,
        // No post or message text in pushes: lock screens show them.
        body: "",
        url: `/post/${fragmentId}`,
        tag: `post:${fragmentId}`,
        actorId: commenterId,
        dedupeKey: commentId ? `reply:${commentId}` : undefined,
      },
    ]);
  } catch (error) {
    console.error("[push] reply:", error);
  }
}

/**
 * Someone replied to your comment. A reply left as "Anonymous · author"
 * says "Anonymous"; a reply to one reaches its real author.
 */
export async function pushCommentReply(replierId: string, fragmentId: string, replyId: string) {
  try {
    const admin = createAdminClient();
    const { data: reply } = await admin
      .from("fragment_comments")
      .select("user_id, parent_id")
      .eq("id", replyId)
      .maybeSingle();
    if (!reply?.parent_id) return;
    const { data: parent } = await admin
      .from("fragment_comments")
      .select("user_id")
      .eq("id", reply.parent_id)
      .maybeSingle();
    if (!parent) return;
    let recipient = parent.user_id as string;
    if (isAnonymousAuthor(recipient)) {
      const { data: author } = await admin
        .from("comment_authors")
        .select("user_id")
        .eq("comment_id", reply.parent_id)
        .maybeSingle();
      if (!author) return;
      recipient = author.user_id as string;
    }
    if (recipient === replierId) return;
    // The recipient muted words in this reply (migration 023).
    if (await mutedFor(recipient, fragmentId, replyId)) return;
    const name = isAnonymousAuthor(reply.user_id as string) ? "Anonymous" : await usernameOf(replierId);
    await queuePushes([
      {
        userId: recipient,
        category: "reply",
        title: `${name} replied to your comment`,
        body: "",
        url: `/post/${fragmentId}#comment-${replyId}`,
        tag: `post:${fragmentId}`,
        // Blocks and mutes still apply to the real person (nothing is shown).
        actorId: replierId,
        dedupeKey: `reply:${replyId}`,
      },
    ]);
  } catch (error) {
    console.error("[push] comment reply:", error);
  }
}

/**
 * Someone reacted to your post: "sal reacted Hug to your post". One push per
 * person and post (switching reactions doesn't push again).
 */
export async function pushReaction(reactorId: string, fragmentId: string, reactionKey: string) {
  try {
    const admin = createAdminClient();
    const [{ data: post }, { data: reactor }] = await Promise.all([
      admin.from("fragments").select("user_id, title").eq("id", fragmentId).maybeSingle(),
      admin.from("profiles").select("username, display_name").eq("id", reactorId).maybeSingle(),
    ]);
    if (!post) return;
    // Anonymous post: the real author (the placeholder has no devices).
    let authorId = post.user_id as string;
    if (isAnonymousAuthor(authorId)) {
      const { data: author } = await admin
        .from("fragment_authors")
        .select("user_id")
        .eq("fragment_id", fragmentId)
        .maybeSingle();
      if (!author || author.user_id === reactorId) return;
      authorId = author.user_id as string;
    }
    await queuePushes([
      {
        userId: authorId,
        category: "reaction",
        title: clip(reactionNotificationText(personName(reactor?.display_name, reactor?.username), reactionKey), 120),
        body: "",
        url: `/post/${fragmentId}`,
        tag: `post:${fragmentId}`,
        actorId: reactorId,
        dedupeKey: `reaction:${fragmentId}:${reactorId}`,
      },
    ]);
  } catch (error) {
    console.error("[push] reaction:", error);
  }
}

/** Someone followed you. Once per follower per week (unfollow/refollow spam). */
export async function pushNewFollower(followerId: string, followingId: string) {
  try {
    const { data: follower } = await createAdminClient()
      .from("profiles")
      .select("username, display_name")
      .eq("id", followerId)
      .maybeSingle();
    await queuePushes([
      {
        userId: followingId,
        category: "follow",
        title: "New follower",
        body: `${personName(follower?.display_name, follower?.username)} followed you`,
        url: follower?.username ? `/profile/${follower.username}` : "/notifications",
        tag: "follows",
        actorId: followerId,
        dedupeKey: `follow:${followerId}`,
      },
    ]);
  } catch (error) {
    console.error("[push] follow:", error);
  }
}

/**
 * A new chapter in a story, or a new post in a quick thread, that people
 * follow. Only once the post is
 * live (and went live in the last day), and only to followers allowed to see it (public: all; followers:
 * those who follow the author; mutuals: both ways; ghost: nobody). Safe to
 * call more than once for the same post (dedupe per post).
 */
export async function pushNewChapter(fragmentId: string) {
  try {
    const admin = createAdminClient();
    const { data: post } = await admin
      .from("fragments")
      .select(
        "id, user_id, title, series_slug, series_title, story_id, is_nsfw, is_draft, published_at, deleted_at, visibility",
      )
      .eq("id", fragmentId)
      .maybeSingle();
    if (
      !post ||
      (!post.series_slug && !post.story_id) ||
      post.is_draft ||
      post.deleted_at ||
      !post.published_at ||
      // Only fresh chapters: editing an old one never pushes it again.
      Date.now() - new Date(post.published_at).getTime() > CHAPTER_FRESH_MS ||
      post.visibility === "ghost" ||
      isArchived(post.visibility)
    ) {
      return;
    }

    // Story followers, or the thread's (series_follows).
    let followers: { user_id: string }[] | null;
    if (post.story_id) {
      const { data } = await admin
        .from("story_follows")
        .select("user_id")
        .eq("story_id", post.story_id)
        .limit(10000);
      followers = data;
    } else {
      ({ data: followers } = await admin
        .from("series_follows")
        .select("user_id")
        .eq("author_id", post.user_id)
        .eq("series_slug", post.series_slug)
        .limit(10000));
    }
    let recipients = (followers ?? []).map((f) => f.user_id as string);
    if (recipients.length === 0) return;

    // NSFW: only followers who have opted in.
    if (post.is_nsfw) {
      const { data: optedIn } = await admin
        .from("profile_private")
        .select("user_id")
        .eq("show_nsfw", true)
        .in("user_id", recipients);
      const ok = new Set((optedIn ?? []).map((r) => r.user_id as string));
      recipients = recipients.filter((id) => ok.has(id));
      if (recipients.length === 0) return;
    }

    if (post.visibility === "followers" || post.visibility === "mutuals") {
      const [{ data: followsAuthor }, { data: authorFollows }] = await Promise.all([
        admin
          .from("follows")
          .select("follower_id")
          .eq("following_id", post.user_id)
          .in("follower_id", recipients),
        post.visibility === "mutuals"
          ? admin
              .from("follows")
              .select("following_id")
              .eq("follower_id", post.user_id)
              .in("following_id", recipients)
          : Promise.resolve({ data: null }),
      ]);
      const a = new Set((followsAuthor ?? []).map((r) => r.follower_id as string));
      const b = authorFollows
        ? new Set(authorFollows.map((r) => r.following_id as string))
        : null;
      recipients = recipients.filter((id) => a.has(id) && (!b || b.has(id)));
    }

    const author = await usernameOf(post.user_id);
    const isStory = !!post.story_id;
    // Not the story's, thread's or chapter's title: no post text in pushes.
    await queuePushes(
      recipients.map((userId) => ({
        userId,
        category: "chapter" as const,
        title: isStory ? "New chapter" : "New in a thread you follow",
        body: isStory ? `${author} posted a new chapter` : `${author} added to the thread`,
        url: isStory ? `/story/${post.story_id}/${post.id}` : `/post/${post.id}`,
        tag: isStory ? `story:${post.story_id}` : `series:${post.user_id}:${post.series_slug}`,
        actorId: post.user_id,
        dedupeKey: `chapter:${post.id}`,
      })),
    );
  } catch (error) {
    console.error("[push] chapter:", error);
  }
}

/**
 * A top-priority report reached /admin/reports: push every active staff
 * member (admins and moderators) who hasn't turned these off.
 */
export async function pushStaffPriorityReport(report: {
  title: string;
  body?: string;
  /** Stops the same report pushing twice. */
  dedupeKey: string;
  /** Where it opens, when it isn't a report. */
  path?: string;
}) {
  const path = report.path ?? "/admin/reports";
  try {
    const { data: staff } = await createAdminClient()
      .from("profiles")
      .select("id")
      .or("is_admin.eq.true,is_moderator.eq.true")
      .eq("account_status", "active");
    if (staff?.length) {
      await queuePushes(
        staff.map((s) => ({
          userId: s.id as string,
          category: "priority_report" as const,
          title: report.title,
          body: report.body ?? `Open ${path}`,
          url: path,
          tag: "priority",
          dedupeKey: report.dedupeKey,
        })),
      );
    }
  } catch (error) {
    console.error("[push] staff priority:", error);
  }
  // Every top-priority item is also emailed to support (once per key).
  await emailStaffPriorityAlert(report);
}

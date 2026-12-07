"use server";

import { createClient } from "@/utils/supabase/server";
import { writeRateLimiter } from "@/utils/rate-limit";
import { moderateText } from "@/utils/text-moderation";
import { slugify } from "@/utils/slug";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { sanitizePostHtml } from "@/utils/sanitize-html";
import { containsSelfHarm, flagSelfHarm } from "@/lib/crisis/self-harm";
import { pushNewChapter } from "@/lib/push/events";

function resolveSeries(seriesTitle?: string | null, seriesPosition?: number | null) {
  const trimmed = seriesTitle?.trim();
  if (!trimmed) return { series_slug: null, series_title: null, series_position: null };
  const slug = slugify(trimmed);
  if (!slug) return { series_slug: null, series_title: null, series_position: null };
  return {
    series_slug: slug,
    series_title: trimmed,
    series_position: Number.isFinite(seriesPosition) && (seriesPosition as number) > 0
      ? Math.floor(seriesPosition as number)
      : null,
  };
}

function resolvePublishedAt(isDraft: boolean, scheduledFor?: string | null, fallback?: string | null) {
  if (isDraft) return null;
  if (scheduledFor) {
    const d = new Date(scheduledFor);
    if (!isNaN(d.getTime())) return d.toISOString();
  }
  return fallback ?? new Date().toISOString();
}

type ActionResult<T = null> = {
  success: boolean;
  error?: string;
  data?: T;
};

/** Post saves: also says whether to show the author crisis resources. */
export type SavePostResult<T = null> = ActionResult<T> & {
  /** Self-harm language: the post is up, show the crisis panel. */
  showCrisisResources?: boolean;
};

/** Live now (not a draft, not scheduled for later)? */
function isLive(isDraft: boolean, publishedAt: string | null): boolean {
  return !isDraft && !!publishedAt && new Date(publishedAt) <= new Date();
}

export async function createFragment(data: {
  title: string;
  content: string;
  commentsOpen: boolean;
  reactionsOpen: boolean;
  isNsfw: boolean;
  isDraft: boolean;
  communityId: string;
  tagIds: string[];
  seriesTitle?: string | null;
  seriesPosition?: number | null;
  scheduledFor?: string | null;
  visibility?: "public" | "followers" | "mutuals" | "ghost";
}): Promise<SavePostResult<{ id: string }>> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Not authenticated" };
  }

  // Rate limit
  const { success: allowed } = await writeRateLimiter.limit(user.id);
  if (!allowed) {
    return { success: false, error: "Too many requests. Please slow down." };
  }

  // Keep only what the editor produces (no style or other attributes).
  const content = sanitizePostHtml(data.content ?? "");

  // Validate content
  if (!content || content.trim().length === 0) {
    return { success: false, error: "Post content is required" };
  }

  if (content.length > 50000) {
    return { success: false, error: "Post content is too long" };
  }

  if (data.title && data.title.length > 300) {
    return { success: false, error: "Post title must be 300 characters or less" };
  }

  // If posting to a community, enforce bans and post permissions
  if (data.communityId) {
    const [{ data: ban }, { data: community }, { data: membership }] = await Promise.all([
      supabase
        .from("community_bans")
        .select("expires_at")
        .eq("community_id", data.communityId)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("communities")
        .select("post_permission, created_by")
        .eq("id", data.communityId)
        .single(),
      supabase
        .from("community_members")
        .select("role")
        .eq("community_id", data.communityId)
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

    if (ban && (!ban.expires_at || new Date(ban.expires_at) > new Date())) {
      return { success: false, error: "You are banned from this community" };
    }
    if (!community) {
      return { success: false, error: "Community not found" };
    }
    if (!membership) {
      return { success: false, error: "You must be a member to post here" };
    }
    const perm = (community as { post_permission?: string }).post_permission ?? "members";
    if (perm === "mods" && membership.role !== "admin" && membership.role !== "moderator") {
      return { success: false, error: "Only mods can post in this community" };
    }
    // 'approval' mode reserved for future: would queue the post for mod review
  }

  // Text moderation: auto-detect NSFW content and flag harmful content
  const textToCheck = `${data.title || ""} ${content}`;
  const textMod = moderateText(textToCheck);
  // Self-harm language (the DM term list): still publishes, but goes to the
  // top of /admin/reports and the author sees crisis resources.
  const selfHarm = containsSelfHarm(data.title, content);

  // Auto-mark NSFW if detected (even if user didn't mark it)
  const isNsfw = data.isNsfw || textMod.nsfw;

  const publishedAt = resolvePublishedAt(data.isDraft, data.scheduledFor);
  const series = resolveSeries(data.seriesTitle, data.seriesPosition);

  const { data: fragment, error } = await supabase
    .from("fragments")
    .insert({
      user_id: user.id,
      title: data.title || "",
      content,
      comments_open: data.commentsOpen,
      reactions_open: data.reactionsOpen,
      is_nsfw: isNsfw,
      is_draft: data.isDraft,
      community_id: data.communityId || "",
      published_at: publishedAt,
      visibility: data.visibility ?? "public",
      ...series,
    })
    .select("id")
    .single();

  if (error || !fragment) {
    console.error("Error creating fragment:", error);
    return { success: false, error: "Failed to create post" };
  }

  // Self-harm: a top-priority flag (once it's published; staff can't see
  // drafts) and a push to staff. Otherwise, harmful text is flagged as before.
  if (selfHarm) {
    if (!data.isDraft) after(() => flagSelfHarm({ postId: fragment.id }));
  } else if (textMod.flagged) {
    await supabase.from("posts_moderation").insert({
      post_id: fragment.id,
      reported_by: null, // Auto-detected
      reason: textMod.reasons.join(", "),
      risk_level: textMod.riskLevel,
      status: "pending",
    });
  }

  // Insert tags
  if (data.tagIds.length > 0) {
    const tagInserts = data.tagIds.map((tagId) => ({
      fragment_id: fragment.id,
      tag_id: tagId,
    }));

    await supabase.from("fragments_tags").insert(tagInserts);
  }

  // A new chapter of a story: push its followers. Scheduled chapters are
  // pushed by /api/cron/publish-scheduled when they go live.
  if (series.series_slug && isLive(data.isDraft, publishedAt)) {
    after(() => pushNewChapter(fragment.id));
  }

  revalidatePath("/explore");

  return {
    success: true,
    data: { id: fragment.id },
    showCrisisResources: selfHarm,
  };
}

export async function updateFragment(
  fragmentId: string,
  data: {
    title: string;
    content: string;
    commentsOpen: boolean;
    reactionsOpen: boolean;
    isNsfw: boolean;
    isDraft: boolean;
    communityId: string;
    publishedAt: string | null;
    seriesTitle?: string | null;
    seriesPosition?: number | null;
    scheduledFor?: string | null;
    visibility?: "public" | "followers" | "mutuals" | "ghost";
  },
): Promise<SavePostResult> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Not authenticated" };
  }

  // Verify ownership
  const { data: existing } = await supabase
    .from("fragments")
    .select("user_id")
    .eq("id", fragmentId)
    .single();

  if (!existing || existing.user_id !== user.id) {
    return { success: false, error: "You can only edit your own posts" };
  }

  // Keep only what the editor produces (no style or other attributes).
  const content = sanitizePostHtml(data.content ?? "");
  if (!content || content.trim().length === 0) {
    return { success: false, error: "Post content is required" };
  }
  if (content.length > 50000) {
    return { success: false, error: "Post content is too long" };
  }
  if (data.title && data.title.length > 300) {
    return { success: false, error: "Post title must be 300 characters or less" };
  }

  // Text moderation on update
  const textToCheck = `${data.title || ""} ${content}`;
  const textMod = moderateText(textToCheck);
  const isNsfw = data.isNsfw || textMod.nsfw;
  const selfHarm = containsSelfHarm(data.title, content);

  const publishedAt = resolvePublishedAt(data.isDraft, data.scheduledFor, data.publishedAt);
  const series = resolveSeries(data.seriesTitle, data.seriesPosition);

  const { error } = await supabase
    .from("fragments")
    .update({
      title: data.title || "",
      content,
      comments_open: data.commentsOpen,
      reactions_open: data.reactionsOpen,
      is_nsfw: isNsfw,
      is_draft: data.isDraft,
      community_id: data.communityId || "",
      published_at: publishedAt,
      ...series,
      ...(data.visibility !== undefined ? { visibility: data.visibility } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", fragmentId);

  if (error) {
    console.error("Error updating fragment:", error);
    return { success: false, error: "Failed to update post" };
  }

  // Flag harmful content on update too (self-harm at top priority, once
  // published; flagSelfHarm skips it if a flag is already pending).
  if (selfHarm) {
    if (!data.isDraft) after(() => flagSelfHarm({ postId: fragmentId }));
  } else if (textMod.flagged) {
    await supabase.from("posts_moderation").insert({
      post_id: fragmentId,
      reported_by: null,
      reason: textMod.reasons.join(", "),
      risk_level: textMod.riskLevel,
      status: "pending",
    });
  }

  // Published from a draft: a new chapter for story followers (each post is
  // pushed at most once, so later edits don't push again).
  if (series.series_slug && isLive(data.isDraft, publishedAt)) {
    after(() => pushNewChapter(fragmentId));
  }

  revalidatePath(`/post/${fragmentId}`);

  return { success: true, showCrisisResources: selfHarm };
}

export async function deleteFragment(
  fragmentId: string,
): Promise<ActionResult> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Not authenticated" };
  }

  // Verify ownership
  const { data: existing } = await supabase
    .from("fragments")
    .select("user_id")
    .eq("id", fragmentId)
    .single();

  if (!existing || existing.user_id !== user.id) {
    return { success: false, error: "You can only delete your own posts" };
  }

  const { error } = await supabase
    .from("fragments")
    .delete()
    .eq("id", fragmentId);

  if (error) {
    console.error("Error deleting fragment:", error);
    return { success: false, error: "Failed to delete post" };
  }

  revalidatePath("/explore");

  return { success: true };
}

export async function toggleFragmentReaction(
  fragmentId: string,
  type: string = "like",
): Promise<ActionResult<{ liked: boolean }>> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Not authenticated" };
  }

  // Rate limit
  const { success: allowed } = await writeRateLimiter.limit(user.id);
  if (!allowed) {
    return { success: false, error: "Too many requests. Please slow down." };
  }

  // Check if reaction exists
  const { data: existing } = await supabase
    .from("fragment_reactions")
    .select("id")
    .eq("fragment_id", fragmentId)
    .eq("user_id", user.id)
    .eq("type", type)
    .maybeSingle();

  if (existing) {
    // Remove reaction
    const { error } = await supabase
      .from("fragment_reactions")
      .delete()
      .eq("id", existing.id);

    if (error) {
      console.error("Error removing reaction:", error);
      return { success: false, error: "Failed to remove reaction" };
    }

    return { success: true, data: { liked: false } };
  } else {
    // Add reaction
    const { error } = await supabase.from("fragment_reactions").insert({
      fragment_id: fragmentId,
      user_id: user.id,
      type,
    });

    if (error) {
      console.error("Error adding reaction:", error);
      return { success: false, error: "Failed to add reaction" };
    }

    // Create notification for post owner (skip if self-like)
    if (type === "like") {
      const { data: fragment } = await supabase
        .from("fragments")
        .select("user_id")
        .eq("id", fragmentId)
        .single();

      if (fragment && fragment.user_id !== user.id) {
        await supabase.rpc("create_notification", {
          p_user_id: fragment.user_id,
          p_type: "reaction",
          p_fragment_id: fragmentId,
        });
      }
    }

    return { success: true, data: { liked: true } };
  }
}

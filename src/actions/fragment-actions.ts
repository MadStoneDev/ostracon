"use server";

import { createClient } from "@/utils/supabase/server";
import { writeRateLimiter } from "@/utils/rate-limit";
import { cookieWriteContext } from "@/lib/server/write-auth";
import { LIKE_REACTION_TYPE_ID, reactionTypeId } from "@/lib/reactions";
import {
  createPost,
  deletePost,
  updatePost,
  type PostVisibility,
} from "@/lib/server/posts";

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

type PostFormData = {
  title: string;
  content: string;
  commentsOpen: boolean;
  reactionsOpen: boolean;
  isNsfw: boolean;
  isDraft: boolean;
  communityId: string;
  seriesTitle?: string | null;
  seriesPosition?: number | null;
  /** Story mode: the chapter's story (creates only). */
  storyId?: string | null;
  scheduledFor?: string | null;
  visibility?: PostVisibility;
  isAnonymous?: boolean;
  contentWarning?: string | null;
};

/**
 * Post writes run in src/lib/server/posts.ts (shared with the JSON API in
 * src/app/api/posts): sanitising, the self-harm check, moderation and rate
 * limits, then a service-role write. These actions only find the caller.
 */
export async function createFragment(
  data: PostFormData & { tagIds: string[]; customTags?: string[] },
): Promise<SavePostResult<{ id: string }>> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const result = await createPost(ctx, data);
  return result.success
    ? { success: true, data: result.data, showCrisisResources: result.showCrisisResources }
    : { success: false, error: result.error };
}

export async function updateFragment(
  fragmentId: string,
  data: PostFormData & { publishedAt: string | null },
): Promise<SavePostResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const result = await updatePost(ctx, fragmentId, data);
  return result.success
    ? { success: true, showCrisisResources: result.showCrisisResources }
    : { success: false, error: result.error };
}

export async function deleteFragment(
  fragmentId: string,
): Promise<ActionResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const result = await deletePost(ctx, fragmentId);
  return result.success ? { success: true } : { success: false, error: result.error };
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

  // fragment_reactions.type is the reaction type's id (src/lib/reactions.ts).
  const typeId = reactionTypeId(type);
  if (!typeId) return { success: false, error: "Unknown reaction" };

  // As the user: RLS decides whether they can see the post at all.
  const { data: fragment } = await supabase
    .from("fragments")
    .select("user_id, reactions_open, is_draft")
    .eq("id", fragmentId)
    .maybeSingle();
  if (!fragment || fragment.is_draft) {
    return { success: false, error: "Post not found" };
  }

  // Check if reaction exists
  const { data: existing } = await supabase
    .from("fragment_reactions")
    .select("id")
    .eq("fragment_id", fragmentId)
    .eq("user_id", user.id)
    .eq("type", typeId)
    .maybeSingle();

  if (existing) {
    // Remove reaction (allowed even after reactions are turned off)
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
    if (fragment.reactions_open === false) {
      return { success: false, error: "Reactions are turned off on this post" };
    }

    // Add reaction
    const { error } = await supabase.from("fragment_reactions").insert({
      fragment_id: fragmentId,
      user_id: user.id,
      type: typeId,
    });

    if (error) {
      console.error("Error adding reaction:", error);
      return { success: false, error: "Failed to add reaction" };
    }

    // Notify the post's author (skip if self-like). For an anonymous post
    // user_id is the placeholder and the database finds the real author.
    if (typeId === LIKE_REACTION_TYPE_ID && fragment.user_id !== user.id) {
      await supabase.rpc("create_notification", {
        p_user_id: fragment.user_id,
        p_type: "reaction",
        p_fragment_id: fragmentId,
      });
    }

    return { success: true, data: { liked: true } };
  }
}

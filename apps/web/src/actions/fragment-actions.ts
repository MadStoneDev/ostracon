"use server";

import { cookieWriteContext } from "@/lib/server/write-auth";
import { setPostReaction } from "@/lib/server/reactions";
import type { ReactionSummary } from "@ostracon/shared/reactions";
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

/** Post saves. */
export type SavePostResult<T = null> = ActionResult<T> & {
  /**
   * Never set since F.32: crisis wording asks first (code
   * "confirm_sensitive") instead of showing the panel after posting. Kept
   * until the form stops reading it (F.33).
   */
  showCrisisResources?: boolean;
  /** Why it was refused, when the form can offer a way on ("quote_unavailable", "confirm_sensitive"). */
  code?: string;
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
  /** Off: nobody can repost it (F.23). */
  allowReposts?: boolean;
  /** A quote post: the original (creates only). */
  quoteOf?: string | null;
  /** Updates only: take the quote off (publish without it). */
  dropQuote?: boolean;
  /** Sensitive (F.32); left out on crisis wording: refused with "confirm_sensitive". */
  isSensitive?: boolean;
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
    ? { success: true, data: result.data }
    : { success: false, error: result.error, code: result.code };
}

export async function updateFragment(
  fragmentId: string,
  // tagIds and customTags, when given, replace the post's tags.
  data: PostFormData & { publishedAt: string | null; tagIds?: string[]; customTags?: string[] },
): Promise<SavePostResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const result = await updatePost(ctx, fragmentId, data);
  return result.success
    ? { success: true }
    : { success: false, error: result.error, code: result.code };
}

export async function deleteFragment(
  fragmentId: string,
): Promise<ActionResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const result = await deletePost(ctx, fragmentId);
  return result.success ? { success: true } : { success: false, error: result.error };
}

/**
 * Set your reaction on a post (switching from another), or remove it with
 * null. Runs src/lib/server/reactions.ts, shared with the JSON API.
 */
export async function setFragmentReaction(
  fragmentId: string,
  reaction: string | null,
): Promise<ActionResult<{ reactions: ReactionSummary }>> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const result = await setPostReaction(ctx, fragmentId, reaction);
  return result.success
    ? { success: true, data: { reactions: result.reactions } }
    : { success: false, error: result.error };
}

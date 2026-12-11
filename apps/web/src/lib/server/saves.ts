import { failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";

/**
 * Saving a post for later (saved_fragments). Shared by the web's server
 * actions (src/actions/save-actions.ts) and the JSON route
 * PUT/DELETE /api/posts/:id/save. Writes as the caller (RLS: only your own
 * rows). Callers apply the rate limit. Server only.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SaveResult = { success: true; saved: boolean } | WriteFailure;

/** Save (on) or unsave (off). Both are idempotent. */
export async function setSaved(
  ctx: Pick<WriteContext, "userId" | "supabase">,
  postId: string,
  on: boolean,
): Promise<SaveResult> {
  if (typeof postId !== "string" || !UUID_RE.test(postId)) return failure("Post not found", 404);
  if (on) {
    const { error } = await ctx.supabase
      .from("saved_fragments")
      .insert({ user_id: ctx.userId, fragment_id: postId });
    // Already saved: nothing to do.
    if (error && error.code !== "23505") {
      console.error("[saves] save failed:", error);
      return failure("Failed to save post", 500);
    }
    return { success: true, saved: true };
  }
  const { error } = await ctx.supabase
    .from("saved_fragments")
    .delete()
    .eq("user_id", ctx.userId)
    .eq("fragment_id", postId);
  if (error) {
    console.error("[saves] unsave failed:", error);
    return failure("Failed to unsave post", 500);
  }
  return { success: true, saved: false };
}

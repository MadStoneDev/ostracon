import { createAdminClient } from "@/utils/supabase/admin";
import type { SupabaseClient } from "@supabase/supabase-js";
import { failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";
import { decodeProfileCursor, encodeProfileCursor } from "@ostracon/shared/profile-tabs";
import { readingTimeMinutes, stripHtml } from "@ostracon/shared/reading";
import { SAVED_EXCERPT_LENGTH, type SavedItem, type SavedPage } from "@ostracon/shared/saved";

/**
 * Saving a post for later (saved_fragments). Shared by the web's server
 * actions (src/actions/save-actions.ts) and the JSON route
 * PUT/DELETE /api/posts/:id/save. Writes
 * only the caller's own rows, with the service role (migration 034). Callers
 * check the account and the rate limit. Server only.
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
    // As the caller: only a post they can see.
    const { data: post, error: readError } = await ctx.supabase
      .from("fragments")
      .select("id")
      .eq("id", postId)
      .maybeSingle();
    if (readError) {
      console.error("[saves] post lookup failed:", readError);
      return failure("Failed to save post", 500);
    }
    if (!post) return failure("Post not found", 404);
    const { error } = await createAdminClient()
      .from("saved_fragments")
      .insert({ user_id: ctx.userId, fragment_id: postId });
    // Already saved: nothing to do.
    if (error && error.code !== "23505") {
      console.error("[saves] save failed:", error);
      return failure("Failed to save post", 500);
    }
    return { success: true, saved: true };
  }
  const { error } = await createAdminClient()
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

type SavedRow = {
  fragment_id: string;
  created_at: string;
  fragments: {
    id: string;
    title: string | null;
    content: string | null;
    is_nsfw: boolean | null;
    is_draft: boolean | null;
    published_at: string | null;
    deleted_at: string | null;
    content_warning: string | null;
    story_id: string | null;
    profiles: { username: string | null; display_name: string | null } | { username: string | null; display_name: string | null }[] | null;
  } | null;
};

/**
 * Your Saved list, most recently saved first (the web's /profile/saved and
 * GET /api/me/saved). Read as you: posts you can no longer see (deleted,
 * hidden by visibility, blocks or NSFW, including an app's APP_NSFW), drafts
 * and posts not yet published are left out, so a page can be short; follow
 * nextCursor until it's null. `total` counts every page. With
 * `collectionId`, only what's in that collection of yours, last added
 * first. Server only.
 */
export async function listSaved(
  supabase: SupabaseClient,
  userId: string,
  options: { cursor?: string | null; limit?: number; collectionId?: string } = {},
): Promise<SavedPage> {
  const limit = options.limit ?? 20;
  let query = supabase
    .from(options.collectionId ? "saved_collection_items" : "saved_fragments")
    .select(
      `fragment_id, created_at, fragments (
        id, title, content, is_nsfw, is_draft, published_at, deleted_at, content_warning, story_id,
        profiles:user_id ( username, display_name )
      )`,
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("fragment_id", { ascending: false })
    .limit(limit + 1);
  if (options.collectionId) query = query.eq("collection_id", options.collectionId);
  const cursor = decodeProfileCursor(options.cursor);
  if (cursor) {
    query = query.or(`created_at.lt."${cursor.at}",and(created_at.eq."${cursor.at}",fragment_id.lt.${cursor.id})`);
  }
  const [{ data, error }, total] = await Promise.all([query, countSaved(supabase, userId, options.collectionId)]);
  if (error) throw new Error(`saved: ${error.message}`);
  const rows = (data ?? []) as unknown as SavedRow[];
  const page = rows.slice(0, limit);
  const items: SavedItem[] = [];
  for (const row of page) {
    const p = row.fragments;
    if (!p || p.is_draft || p.deleted_at) continue;
    const author = Array.isArray(p.profiles) ? p.profiles[0] : p.profiles;
    const content = p.content ?? "";
    items.push({
      postId: p.id,
      savedAt: row.created_at,
      title: p.title,
      excerpt: stripHtml(content).slice(0, SAVED_EXCERPT_LENGTH),
      minutesToRead: readingTimeMinutes(content),
      author: author?.username ? { username: author.username, displayName: author.display_name } : null,
      isNsfw: !!p.is_nsfw,
      contentWarning: p.content_warning?.trim() || null,
      storyId: p.story_id,
    });
  }
  const last = page[page.length - 1];
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeProfileCursor({ at: last.created_at, id: last.fragment_id }) : null,
    total,
  };
}

/**
 * How many saved posts you can still see, across every page: the same rules
 * as the list (the inner join drops posts RLS hides from you; drafts,
 * scheduled and deleted posts are filtered out).
 */
export async function countSaved(supabase: SupabaseClient, userId: string, collectionId?: string): Promise<number> {
  let query = supabase
    .from(collectionId ? "saved_collection_items" : "saved_fragments")
    .select("fragment_id, fragments!inner(id)", { count: "exact", head: true })
    .eq("user_id", userId)
    .not("fragments.is_draft", "is", true)
    .is("fragments.deleted_at", null);
  if (collectionId) query = query.eq("collection_id", collectionId);
  const { count, error } = await query;
  if (error) throw new Error(`saved count: ${error.message}`);
  return count ?? 0;
}

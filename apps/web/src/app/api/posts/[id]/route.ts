import { apiCaller, bool, readJsonBody, respond, str } from "@/lib/server/api";
import { deletePost, updatePost, type PostInput } from "@/lib/server/posts";
import { postOwner } from "@/lib/server/post-owner";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * PATCH /api/posts/:id: edit your post (fields left out keep their value;
 * tagIds or customTags replace its tags, with the same rules as posting;
 * quoteOf: null takes the quote off). Publishing a draft that quotes a post
 * checks the original can still be quoted (409 quote_unavailable if not);
 * crisis wording going live needs isSensitive (409 confirm_sensitive).
 * DELETE /api/posts/:id: delete your post. See docs/api.md.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const b = parsed.body;

  // Start from the post as it is. Ownership by the real author (an
  // anonymous post's user_id is the placeholder).
  const owner = await postOwner(id);
  if (!owner || owner.ownerId !== caller.ctx.userId) {
    return respond({ success: false, error: "You can only edit your own posts", status: 403 });
  }
  const { data: post } = await createAdminClient()
    .from("fragments")
    .select(
      "title, content, comments_open, reactions_open, is_nsfw, is_draft, community_id, published_at, series_title, series_position, visibility, is_anonymous, content_warning",
    )
    .eq("id", id)
    .maybeSingle();
  if (!post) {
    return respond({ success: false, error: "Post not found", status: 404 });
  }

  const input: PostInput = {
    title: "title" in b ? (str(b.title) ?? "") : (post.title ?? ""),
    content: "content" in b ? (str(b.content) ?? "") : post.content,
    commentsOpen: bool(b.commentsOpen) ?? post.comments_open ?? true,
    reactionsOpen: bool(b.reactionsOpen) ?? post.reactions_open ?? true,
    isNsfw: bool(b.isNsfw) ?? post.is_nsfw ?? false,
    isDraft: bool(b.isDraft) ?? post.is_draft ?? false,
    communityId: "communityId" in b ? (str(b.communityId) ?? null) : post.community_id,
    seriesTitle: "seriesTitle" in b ? (str(b.seriesTitle) ?? null) : post.series_title,
    seriesPosition:
      "seriesPosition" in b
        ? typeof b.seriesPosition === "number" ? b.seriesPosition : null
        : post.series_position,
    scheduledFor: str(b.scheduledFor) ?? null,
    visibility: (str(b.visibility) ?? post.visibility) as PostInput["visibility"],
    isAnonymous: bool(b.isAnonymous) ?? post.is_anonymous ?? false,
    contentWarning:
      "contentWarning" in b ? (b.contentWarning as string | null) : post.content_warning,
    publishedAt: post.published_at,
    // Left out: keeps its current setting (updatePost reads it).
    allowReposts: bool(b.allowReposts),
    // quoteOf: null takes a draft's quote off (it can't be changed to another post).
    dropQuote: "quoteOf" in b && b.quoteOf === null,
    // Left out: keeps its current setting (updatePost reads it), and
    // crisis wording going live may be refused with 409 confirm_sensitive.
    isSensitive: bool(b.isSensitive),
    sensitiveConfirmed: bool(b.sensitiveConfirmed),
  };
  // Tags: either list given replaces them all (an empty pair clears them).
  if ("tagIds" in b || "customTags" in b) {
    const names = (v: unknown) =>
      Array.isArray(v) ? v.filter((t): t is string => typeof t === "string") : [];
    input.tagIds = names(b.tagIds);
    input.customTags = names(b.customTags);
  }

  const result = await updatePost(caller.ctx, id, input);
  return result.success
    ? respond({ success: true, id })
    : respond(result);
}

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const result = await deletePost(caller.ctx, id);
  return result.success ? respond({ success: true, deleted: true }) : respond(result);
}

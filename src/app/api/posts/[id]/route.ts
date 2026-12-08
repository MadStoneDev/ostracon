import { apiCaller, bool, readJsonBody, respond, str } from "@/lib/server/api";
import { deletePost, updatePost, type PostInput } from "@/lib/server/posts";

/**
 * PATCH /api/posts/:id: edit your post (fields left out keep their value).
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

  // Start from the post as it is (read as the user: their own posts only).
  const { data: post } = await caller.ctx.supabase
    .from("fragments")
    .select(
      "user_id, title, content, comments_open, reactions_open, is_nsfw, is_draft, community_id, published_at, series_title, series_position, visibility",
    )
    .eq("id", id)
    .maybeSingle();
  if (!post || post.user_id !== caller.ctx.userId) {
    return respond({ success: false, error: "You can only edit your own posts", status: 403 });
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
    publishedAt: post.published_at,
  };

  const result = await updatePost(caller.ctx, id, input);
  return result.success
    ? respond({ success: true, id, showCrisisResources: result.showCrisisResources })
    : respond(result);
}

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const result = await deletePost(caller.ctx, id);
  return result.success ? respond({ success: true, deleted: true }) : respond(result);
}

import { apiCaller, bool, readJsonBody, respond, str } from "@/lib/server/api";
import { createPost, type PostInput } from "@/lib/server/posts";

/**
 * POST /api/stories/:id/chapters: add a chapter to your story (at the end).
 * Edit or delete a chapter with PATCH/DELETE /api/posts/:chapterId. See
 * docs/api.md.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const b = parsed.body;

  const input: PostInput = {
    storyId: id,
    title: str(b.title) ?? "",
    content: str(b.content) ?? "",
    commentsOpen: bool(b.commentsOpen),
    reactionsOpen: bool(b.reactionsOpen),
    isDraft: bool(b.isDraft),
    scheduledFor: str(b.scheduledFor) ?? null,
    visibility: str(b.visibility) as PostInput["visibility"],
    tagIds: Array.isArray(b.tagIds) ? b.tagIds.filter((t): t is string => typeof t === "string") : [],
    customTags: Array.isArray(b.customTags)
      ? b.customTags.filter((t): t is string => typeof t === "string")
      : [],
  };

  const result = await createPost(caller.ctx, input);
  return result.success
    ? respond({ success: true, id: result.data.id, showCrisisResources: result.showCrisisResources }, 201)
    : respond(result);
}

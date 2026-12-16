import { apiCaller, readJsonBody, respond } from "@/lib/server/api";
import { createPost } from "@/lib/server/posts";
import { chapterInput } from "@/lib/chapter-input";

/**
 * POST /api/stories/:id/chapters: add a chapter to your story (at the end).
 * `allowReposts` left out takes the previous chapter's setting (on for a
 * first chapter). `isAnonymous: true` is refused: stories show your name.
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

  const result = await createPost(caller.ctx, chapterInput(id, parsed.body));
  return result.success
    ? respond({ success: true, id: result.data.id, showCrisisResources: result.showCrisisResources }, 201)
    : respond(result);
}

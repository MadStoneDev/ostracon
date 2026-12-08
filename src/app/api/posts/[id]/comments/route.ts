import { apiCaller, readJsonBody, respond } from "@/lib/server/api";
import { createComment } from "@/lib/server/comments";

/** POST /api/posts/:id/comments: comment on a post. See docs/api.md. */
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;

  const result = await createComment(caller.ctx, id, parsed.body.content, parsed.body.parentId);
  return result.success
    ? respond({ success: true, id: result.data.id, showCrisisResources: result.showCrisisResources }, 201)
    : respond(result);
}

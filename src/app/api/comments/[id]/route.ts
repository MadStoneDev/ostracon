import { apiCaller, readJsonBody, respond } from "@/lib/server/api";
import { removeOwnComment, updateComment } from "@/lib/server/comments";

/**
 * PATCH /api/comments/:id: edit your comment.
 * DELETE /api/comments/:id: delete your comment. See docs/api.md.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;

  const result = await updateComment(caller.ctx, id, parsed.body.content);
  return result.success
    ? respond({ success: true, id, showCrisisResources: result.showCrisisResources })
    : respond(result);
}

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const result = await removeOwnComment(caller.ctx, id);
  return result.success ? respond({ success: true, deleted: true }) : respond(result);
}

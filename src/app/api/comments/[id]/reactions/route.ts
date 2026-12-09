import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError, respond } from "@/lib/server/api";
import { setCommentLike } from "@/lib/server/comment-reactions";

/**
 * PUT/DELETE /api/comments/:id/reactions (docs/api.md): like or unlike a
 * comment. Session cookie or Bearer, the account rules and the write rate
 * limit, then the web's code (src/lib/server/comment-reactions.ts). Both are
 * idempotent and answer `{ liked, likeCount }`. Clients can't write
 * comment_reactions directly since migration 018.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PUT(request: Request, { params }: Params) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError("Comment not found", 404);
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  return respond(await setCommentLike(auth.user, id, true));
}

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError("Comment not found", 404);
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  return respond(await setCommentLike(auth.user, id, false));
}

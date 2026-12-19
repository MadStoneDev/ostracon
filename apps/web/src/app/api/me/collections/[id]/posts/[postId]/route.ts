import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError, respond } from "@/lib/server/api";
import { setInCollection } from "@/lib/server/collections";

/**
 * PUT /api/me/collections/:id/posts/:postId: put a post in the collection
 * (saving it if it isn't saved). DELETE takes it out; it stays saved.
 * Supporters only, both idempotent. See docs/api.md › Ostracon+.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; postId: string }> };

async function handle(request: Request, { params }: Params, on: boolean) {
  const { id, postId } = await params;
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  if (!isUuid(id)) return jsonError("Collection not found", 404);
  if (!isUuid(postId)) return jsonError("Post not found", 404);
  return respond(await setInCollection(auth.user, id, postId, on));
}

export async function PUT(request: Request, ctx: Params) {
  return handle(request, ctx, true);
}

export async function DELETE(request: Request, ctx: Params) {
  return handle(request, ctx, false);
}

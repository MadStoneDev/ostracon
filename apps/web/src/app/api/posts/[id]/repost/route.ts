import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError, respond } from "@/lib/server/api";
import { setRepost } from "@/lib/server/reposts";

/**
 * PUT /api/posts/:id/repost: repost it (public, non-anonymous posts whose
 * author allows reposts; not your own; not across a block). The author is
 * notified. DELETE undoes it. Both idempotent: { "reposted": boolean }.
 * See docs/api.md.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function handle(request: Request, { params }: Params, on: boolean) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError("Post not found", 404);
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  return respond(await setRepost(auth.user, id, on));
}

export async function PUT(request: Request, ctx: Params) {
  return handle(request, ctx, true);
}

export async function DELETE(request: Request, ctx: Params) {
  return handle(request, ctx, false);
}

import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { respond } from "@/lib/server/api";
import { setThreadFollow } from "@/lib/server/series";

type Params = { params: Promise<{ id: string; slug: string }> };

/**
 * PUT /api/users/:id/series/:slug/follow: follow a quick thread (a push when
 * the next part is posted). DELETE: stop. `{ "following": bool }` (F.28).
 * See docs/api.md › Posts.
 */
async function handle(request: Request, { params }: Params, follow: boolean) {
  const { id, slug } = await params;
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter, rateLimitKey: "series-follow" });
  if ("response" in auth) return auth.response;
  return respond(await setThreadFollow(auth.user, id, slug, follow));
}

export const PUT = (request: Request, ctx: Params) => handle(request, ctx, true);
export const DELETE = (request: Request, ctx: Params) => handle(request, ctx, false);

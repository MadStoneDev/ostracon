import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError, respond } from "@/lib/server/api";
import { setSaved } from "@/lib/server/saves";

/**
 * PUT /api/posts/:id/save: save the post for later (your Saved list).
 * DELETE takes it out. Both idempotent: { "saved": boolean }.
 * See docs/api.md.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function handle(request: Request, { params }: Params, on: boolean) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError("Post not found", 404);
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  return respond(await setSaved(auth.user, id, on));
}

export async function PUT(request: Request, ctx: Params) {
  return handle(request, ctx, true);
}

export async function DELETE(request: Request, ctx: Params) {
  return handle(request, ctx, false);
}

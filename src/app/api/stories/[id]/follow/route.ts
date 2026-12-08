import { apiCaller, respond } from "@/lib/server/api";
import { setStoryFollow } from "@/lib/server/stories";

/**
 * PUT /api/stories/:id/follow: follow a story (a push for each new chapter).
 * DELETE /api/stories/:id/follow: unfollow. See docs/api.md.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function handle(request: Request, { params }: Params, follow: boolean) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const result = await setStoryFollow(caller.ctx, id, follow);
  return result.success ? respond({ success: true, following: result.following }) : respond(result);
}

export async function PUT(request: Request, ctx: Params) {
  return handle(request, ctx, true);
}

export async function DELETE(request: Request, ctx: Params) {
  return handle(request, ctx, false);
}

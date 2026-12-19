import { revalidatePath } from "next/cache";
import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError, respond } from "@/lib/server/api";
import { setPinned } from "@/lib/server/pins";

/**
 * PUT /api/posts/:id/pin: pin one of your own public posts to your profile
 * (supporters only, up to 3). DELETE unpins it. Both idempotent:
 * { "pinned": boolean }. See docs/api.md › Ostracon+.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function handle(request: Request, { params }: Params, on: boolean) {
  const { id } = await params;
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  if (!isUuid(id)) return jsonError("Post not found", 404);
  const result = await setPinned(auth.user.userId, id, on);
  const username = auth.user.profile?.username;
  if (result.success && username) revalidatePath(`/profile/${username}`);
  return respond(result);
}

export async function PUT(request: Request, ctx: Params) {
  return handle(request, ctx, true);
}

export async function DELETE(request: Request, ctx: Params) {
  return handle(request, ctx, false);
}

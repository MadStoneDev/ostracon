import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { readJsonBody, respond } from "@/lib/server/api";
import { reorderProfilePhotos } from "@/lib/server/profile-photos";

/**
 * PUT /api/me/photos/order {"ids": [...]}: your photos in a new order,
 * every one of them once (docs/api.md › Profile photos).
 */
export async function PUT(request: Request) {
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  return respond(await reorderProfilePhotos(auth.user.supabase, auth.user.userId, parsed.body.ids));
}

import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError, readJsonBody, respond } from "@/lib/server/api";
import { deleteProfilePhoto, setProfilePhotoAlt } from "@/lib/server/profile-photos";

/**
 * One of your profile photos (docs/api.md › Profile photos).
 * PATCH /api/me/photos/:id {"alt": "…" | null}: change its alt text.
 * DELETE /api/me/photos/:id: delete it (and its file). Idempotent.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError("Photo not found", 404);
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  if (!("alt" in parsed.body)) return jsonError("alt is required (text, or null to remove it)", 400);
  return respond(await setProfilePhotoAlt(auth.user.supabase, auth.user.userId, id, parsed.body.alt));
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError("Photo not found", 404);
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  return respond(await deleteProfilePhoto(auth.user.supabase, auth.user.userId, id));
}

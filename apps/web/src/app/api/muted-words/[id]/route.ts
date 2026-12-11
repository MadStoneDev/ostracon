import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError, respond } from "@/lib/server/api";
import { removeMutedWord } from "@/lib/server/muted-words";

/** DELETE /api/muted-words/:id: unmute. Idempotent. See docs/api.md "Muted words". */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError("Muted word not found", 404);
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  return respond(await removeMutedWord(auth.user.supabase, auth.user.userId, id));
}

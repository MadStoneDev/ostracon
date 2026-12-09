import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError, respond } from "@/lib/server/api";
import { declineRequest } from "@/lib/server/conversation-requests";

/**
 * POST /api/conversations/:id/decline (docs/api.md): decline a message
 * request (deletes it) or a group invite (leaves the group). Session cookie
 * or Bearer, the account rules and the write rate limit, then the web's
 * code (src/lib/server/conversation-requests.ts).
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError("Conversation not found", 404);
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  return respond(await declineRequest(auth.user, id));
}

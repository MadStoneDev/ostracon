import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError, respond } from "@/lib/server/api";
import { leaveGroup } from "@/lib/server/conversation-requests";

/**
 * POST /api/conversations/:id/leave (docs/api.md › Messages): leave a group
 * chat. The others see "<name> left"; you get no more messages or pushes
 * from it and can only rejoin through a new invite you accept. 400 for a
 * 1:1 (those keep Delete) or a pending invite (decline it instead).
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError("Conversation not found", 404);
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  return respond(await leaveGroup(auth.user, id));
}

import { messageRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError, readJsonBody, respond } from "@/lib/server/api";
import { inviteToGroup } from "@/lib/server/conversation-requests";

/**
 * POST /api/conversations/:id/members {"userId": "…"} (docs/api.md ›
 * Messages): invite someone into a group you're in. Returns their status:
 * "pending" (an invite they accept) or "accepted" (they follow you and
 * never left). Someone who left the group is always "pending".
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError("Conversation not found", 404);
  const auth = await apiAuth(request, { rateLimit: messageRateLimiter });
  if ("response" in auth) return auth.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  return respond(await inviteToGroup(auth.user, id, parsed.body.userId), 201);
}

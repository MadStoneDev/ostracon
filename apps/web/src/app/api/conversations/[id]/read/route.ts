import { readingRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError, respond } from "@/lib/server/api";
import { markConversationRead } from "@/lib/server/read-marks";

/** POST /api/conversations/:id/read: you've seen it up to now (docs/api.md). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError("Conversation not found", 404);
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "read" });
  if ("response" in auth) return auth.response;
  return respond(await markConversationRead(auth.user.userId, id));
}

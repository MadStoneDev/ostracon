import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError, readJsonBody, respond } from "@/lib/server/api";
import { muteConversation, unmuteConversation } from "@/lib/server/conversation-requests";

/**
 * PUT/DELETE /api/conversations/:id/mute (docs/api.md): mute (optional
 * `{ "hours": n }`) or unmute a conversation you're in. Session cookie or
 * Bearer, the account rules and the write rate limit, then the web's code
 * (src/lib/server/conversation-requests.ts). Both are idempotent.
 */

type Params = { params: Promise<{ id: string }> };

export async function PUT(request: Request, { params }: Params) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError("Conversation not found", 404);
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;

  let hours: number | undefined;
  if (request.headers.get("content-type")) {
    const parsed = await readJsonBody(request);
    if ("response" in parsed) return parsed.response;
    const raw = parsed.body.hours;
    if (raw !== undefined && raw !== null) {
      if (typeof raw !== "number") return jsonError("hours must be a number", 400);
      hours = raw;
    }
  }
  return respond(await muteConversation(auth.user, id, hours));
}

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError("Conversation not found", 404);
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  return respond(await unmuteConversation(auth.user, id));
}

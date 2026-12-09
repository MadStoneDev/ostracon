import { NextResponse } from "next/server";
import { messageRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { readJsonBody, respond } from "@/lib/server/api";
import { startConversation } from "@/lib/server/conversations";

/**
 * POST /api/conversations: start a chat or a group (docs/api.md), running
 * the web's createConversation code (src/lib/server/conversations.ts):
 * blocks, each person's message settings, request rules and the group-invite
 * pushes. `201 { id }` for a new conversation; `200 { id, existing: true }`
 * when a 1:1 with that person already exists.
 */
export async function POST(request: Request) {
  const auth = await apiAuth(request, { rateLimit: messageRateLimiter });
  if ("response" in auth) return auth.response;

  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const { body } = parsed;

  const result = await startConversation(auth.user, {
    participantIds: body.participantIds,
    title: body.title,
    isGroup: body.isGroup,
  });
  if (!result.success) return respond(result);
  return result.existing
    ? NextResponse.json({ id: result.id, existing: true }, { status: 200 })
    : NextResponse.json({ id: result.id }, { status: 201 });
}

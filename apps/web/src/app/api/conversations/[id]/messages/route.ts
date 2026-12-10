import { apiCaller, readJsonBody, respond, str } from "@/lib/server/api";
import { sendDirectMessage } from "@/lib/server/messages";

/** POST /api/conversations/:id/messages: send a message. See docs/api.md. */
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const b = parsed.body;

  const result = await sendDirectMessage(caller.ctx, id, {
    content: typeof b.content === "string" ? b.content : null,
    messageType: str(b.messageType) ?? "text",
    mediaUrl: str(b.mediaUrl) ?? null,
    mediaAlt: str(b.mediaAlt) ?? null,
  });
  return result.success
    ? respond({ success: true, message: result.data, showCrisisResources: result.showCrisisResources }, 201)
    : respond(result);
}

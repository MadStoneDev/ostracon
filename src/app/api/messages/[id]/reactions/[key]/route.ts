import { apiCaller, respond } from "@/lib/server/api";
import { setMessageReaction } from "@/lib/server/message-reactions";

/**
 * PUT /api/messages/:id/reactions/:key: add that reaction ("hug") to the
 * message. DELETE takes it back. Both answer with the message's reactions.
 * A removal is an update (removed_at), never a deleted row. See docs/api.md.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; key: string }> };

export async function PUT(request: Request, { params }: Params) {
  const { id, key } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  return respond(await setMessageReaction(caller.ctx, id, key, true));
}

export async function DELETE(request: Request, { params }: Params) {
  const { id, key } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  return respond(await setMessageReaction(caller.ctx, id, key, false));
}

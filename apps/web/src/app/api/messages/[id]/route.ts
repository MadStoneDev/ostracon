import { apiCaller, respond } from "@/lib/server/api";
import { deleteOwnMessage } from "@/lib/server/messages";

/** DELETE /api/messages/:id: delete (hide) a message you sent. See docs/api.md. */
export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const result = await deleteOwnMessage(caller.ctx, id);
  return result.success ? respond({ success: true, deleted: true }) : respond(result);
}

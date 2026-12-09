"use server";

import { cookieWriteContext } from "@/lib/server/write-auth";
import { setMessageReaction } from "@/lib/server/message-reactions";
import type { MessageReactionCount } from "@ostracon/shared/message-reactions";

type ActionResult<T = null> = {
  success: boolean;
  error?: string;
  data?: T;
};

/**
 * Toggle one of the message reactions (packages/shared/src/message-reactions.ts)
 * on a message, by key ("hug"). Old emoji for the same reaction go with it.
 * The same code as PUT/DELETE /api/messages/:id/reactions/:key; removing is
 * an update, never a delete (migration 017).
 */
export async function toggleMessageReaction(
  messageId: string,
  key: string,
): Promise<ActionResult<{ reactions: MessageReactionCount[] }>> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const result = await setMessageReaction(ctx, messageId, key, "toggle");
  if (!result.success) return { success: false, error: result.error };
  return { success: true, data: { reactions: result.reactions } };
}

"use server";

import { actionWriter } from "@/lib/server/action-auth";
import {
  muteConversation as mute,
  unmuteConversation as unmute,
} from "@/lib/server/conversation-requests";

/**
 * Mute and unmute a conversation (src/lib/server/conversation-requests.ts;
 * PUT/DELETE /api/conversations/:id/mute run the same code).
 */

type ActionResult = {
  success: boolean;
  error?: string;
};

export async function muteConversation(
  conversationId: string,
  duration?: number, // hours, optional
): Promise<ActionResult> {
  const caller = await actionWriter();
  if ("error" in caller) return { success: false, error: caller.error };
  const { ctx } = caller;

  const result = await mute(ctx, conversationId, duration || undefined);
  if (!result.success) return { success: false, error: result.error };
  return { success: true };
}

export async function unmuteConversation(
  conversationId: string,
): Promise<ActionResult> {
  const caller = await actionWriter();
  if ("error" in caller) return { success: false, error: caller.error };
  const { ctx } = caller;
  const result = await unmute(ctx, conversationId);
  if (!result.success) return { success: false, error: result.error };
  return { success: true };
}

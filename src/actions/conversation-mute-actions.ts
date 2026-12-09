"use server";

import { writeRateLimiter } from "@/utils/rate-limit";
import { cookieWriteContext } from "@/lib/server/write-auth";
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
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };

  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) {
    return { success: false, error: "Too many requests. Please slow down." };
  }

  const result = await mute(ctx, conversationId, duration || undefined);
  if (!result.success) return { success: false, error: result.error };
  return { success: true };
}

export async function unmuteConversation(
  conversationId: string,
): Promise<ActionResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };

  const result = await unmute(ctx, conversationId);
  if (!result.success) return { success: false, error: result.error };
  return { success: true };
}

"use server";

import { messageRateLimiter } from "@/utils/rate-limit";
import { cookieWriteContext } from "@/lib/server/write-auth";
import { startConversation } from "@/lib/server/conversations";
import { acceptRequest, declineRequest, leaveGroup } from "@/lib/server/conversation-requests";
import { writeRateLimiter } from "@/utils/rate-limit";

type ActionResult<T = null> = {
  success: boolean;
  error?: string;
  data?: T;
};

export async function createConversation(
  participantIds: string[],
  title?: string,
  isGroup: boolean = false,
): Promise<ActionResult<{ id: string }>> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };

  // Rate limit
  const { success: allowed } = await messageRateLimiter.limit(ctx.userId);
  if (!allowed) {
    return { success: false, error: "Too many requests. Please slow down." };
  }

  // src/lib/server/conversations.ts (POST /api/conversations runs the same code).
  const result = await startConversation(ctx, { participantIds, title, isGroup });
  if (!result.success) return { success: false, error: result.error };
  return { success: true, data: { id: result.id } };
}

/**
 * Accept a pending request: a group invite (your own membership) or a 1:1
 * request. src/lib/server/conversation-requests.ts (POST
 * /api/conversations/:id/accept runs the same code).
 */
export async function acceptMessageRequest(
  conversationId: string,
): Promise<ActionResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const result = await acceptRequest(ctx, conversationId);
  if (!result.success) return { success: false, error: result.error };
  return { success: true };
}

/**
 * Decline a pending request: a group invite removes you from the group, a
 * 1:1 request is deleted. src/lib/server/conversation-requests.ts (POST
 * /api/conversations/:id/decline runs the same code).
 */
export async function declineMessageRequest(
  conversationId: string,
): Promise<ActionResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const result = await declineRequest(ctx, conversationId);
  if (!result.success) return { success: false, error: result.error };
  return { success: true };
}

/**
 * Leave a group chat ("Leave group" in the conversation menu). The others
 * see "<name> left"; you get no more messages or pushes from it.
 * src/lib/server/conversation-requests.ts (POST
 * /api/conversations/:id/leave runs the same code).
 */
export async function leaveGroupChat(conversationId: string): Promise<ActionResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) return { success: false, error: "Too many requests. Please slow down." };
  const result = await leaveGroup(ctx, conversationId);
  if (!result.success) return { success: false, error: result.error };
  return { success: true };
}

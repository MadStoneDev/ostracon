"use server";

import { messageRateLimiter } from "@/utils/rate-limit";
import { cookieWriteContext } from "@/lib/server/write-auth";
import { startConversation } from "@/lib/server/conversations";
import { acceptRequest, declineRequest, inviteToGroup, leaveGroup } from "@/lib/server/conversation-requests";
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

/**
 * "Add people" in a group: invite each picked person (the same code as
 * POST /api/conversations/:id/members, one call per person, each counted
 * by the message rate limit). Returns who was invited and who couldn't be,
 * with the reason.
 */
export async function inviteToGroupChat(
  conversationId: string,
  userIds: string[],
): Promise<ActionResult<{ invited: string[]; refused: { userId: string; error: string }[] }>> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  if (!Array.isArray(userIds) || userIds.length === 0) return { success: false, error: "Pick someone to add" };
  const invited: string[] = [];
  const refused: { userId: string; error: string }[] = [];
  for (const userId of Array.from(new Set(userIds))) {
    const { success: allowed } = await messageRateLimiter.limit(ctx.userId);
    if (!allowed) {
      refused.push({ userId, error: "Too many requests. Please slow down." });
      continue;
    }
    const result = await inviteToGroup(ctx, conversationId, userId);
    if (result.success) invited.push(userId);
    else refused.push({ userId, error: result.error });
  }
  return { success: invited.length > 0 || refused.length === 0, data: { invited, refused } };
}

"use server";

import { createClient } from "@/utils/supabase/server";
import { messageRateLimiter } from "@/utils/rate-limit";
import { cookieWriteContext } from "@/lib/server/write-auth";
import { startConversation } from "@/lib/server/conversations";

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
 * request (the conversation; only a participant other than the initiator).
 */
export async function acceptMessageRequest(
  conversationId: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Not authenticated" };

  // Participant check
  const { data: membership } = await supabase
    .from("conversation_participants")
    .select("user_id, status")
    .eq("conversation_id", conversationId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!membership) return { success: false, error: "Not a participant" };

  if (membership.status === "pending") {
    const { data, error } = await supabase
      .from("conversation_participants")
      .update({ status: "accepted" })
      .eq("conversation_id", conversationId)
      .eq("user_id", user.id)
      .eq("status", "pending")
      .select("user_id");
    if (error) {
      console.error("Error accepting group invite:", error);
      return { success: false, error: "Failed to accept the invite" };
    }
    if (!data || data.length === 0) {
      return { success: false, error: "Invite not found" };
    }
    return { success: true };
  }

  const { data: conversation } = await supabase
    .from("conversations")
    .select("initiated_by")
    .eq("id", conversationId)
    .single();
  if (conversation?.initiated_by === user.id) {
    return { success: false, error: "The sender can't accept their own request" };
  }

  const { error } = await supabase
    .from("conversations")
    .update({ is_accepted: true })
    .eq("id", conversationId);
  if (error) return { success: false, error: error.message };

  return { success: true };
}

/**
 * Decline a pending request. A group invite removes you from the group (the
 * group carries on for everyone else). A 1:1 request deletes the
 * conversation; any sent messages cascade via FK.
 */
export async function declineMessageRequest(
  conversationId: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Not authenticated" };

  const { data: membership } = await supabase
    .from("conversation_participants")
    .select("user_id, status")
    .eq("conversation_id", conversationId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!membership) return { success: false, error: "Not a participant" };

  if (membership.status === "pending") {
    const { error } = await supabase
      .from("conversation_participants")
      .delete()
      .eq("conversation_id", conversationId)
      .eq("user_id", user.id);
    if (error) {
      console.error("Error declining group invite:", error);
      return { success: false, error: "Failed to decline the invite" };
    }
    return { success: true };
  }

  const { error } = await supabase
    .from("conversations")
    .delete()
    .eq("id", conversationId);
  if (error) return { success: false, error: error.message };

  return { success: true };
}

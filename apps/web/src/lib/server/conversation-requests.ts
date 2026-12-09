import { failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";
import { MAX_MUTE_HOURS } from "@/lib/server/relationships";

/**
 * Message requests (accept, decline) and muting a conversation, shared by
 * the web's server actions (src/actions/conversation-actions.ts,
 * conversation-mute-actions.ts) and the JSON routes
 * (POST /api/conversations/:id/accept|decline, PUT/DELETE
 * /api/conversations/:id/mute). Reads and writes go through the user's
 * client, so row-level security still decides what they may change; the
 * checks here turn its silent no-ops into errors. Callers check who is
 * asking and the rate limit. No notifications: accepting or declining tells
 * nobody (as on the web). Server only.
 */

export type ConversationResult<T extends Record<string, unknown>> = ({ success: true } & T) | WriteFailure;

const NOT_FOUND = "Conversation not found";

type Membership = { status: string | null };

/** Your row in the conversation, or null (not in it, or no such conversation). */
async function membershipOf(ctx: WriteContext, conversationId: string): Promise<Membership | null | WriteFailure> {
  const { data, error } = await ctx.supabase
    .from("conversation_participants")
    .select("user_id, status")
    .eq("conversation_id", conversationId)
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (error) {
    console.error("[conversations] membership lookup failed:", error);
    return failure("Something went wrong. Please try again.", 500);
  }
  return data ? { status: (data as { status?: string | null }).status ?? null } : null;
}

function isFailure(value: unknown): value is WriteFailure {
  return !!value && typeof value === "object" && (value as { success?: unknown }).success === false;
}

type ConversationRow = { initiated_by: string | null; is_accepted: boolean | null; is_group: boolean | null };

async function conversationRow(ctx: WriteContext, conversationId: string): Promise<ConversationRow | null | WriteFailure> {
  const { data, error } = await ctx.supabase
    .from("conversations")
    .select("initiated_by, is_accepted, is_group")
    .eq("id", conversationId)
    .maybeSingle();
  if (error) {
    console.error("[conversations] lookup failed:", error);
    return failure("Something went wrong. Please try again.", 500);
  }
  return (data as ConversationRow | null) ?? null;
}

/**
 * Accept a pending request: a group invite (your own membership) or a 1:1
 * request (the conversation; only someone other than the sender).
 * Accepting again is fine.
 */
export async function acceptRequest(
  ctx: WriteContext,
  conversationId: string,
): Promise<ConversationResult<{ accepted: true; group: boolean }>> {
  const membership = await membershipOf(ctx, conversationId);
  if (isFailure(membership)) return membership;
  if (!membership) return failure(NOT_FOUND, 404);

  if (membership.status === "pending") {
    const { data, error } = await ctx.supabase
      .from("conversation_participants")
      .update({ status: "accepted" })
      .eq("conversation_id", conversationId)
      .eq("user_id", ctx.userId)
      .eq("status", "pending")
      .select("user_id");
    if (error) {
      console.error("Error accepting group invite:", error);
      return failure("Failed to accept the invite", 500);
    }
    if (!data || data.length === 0) return failure("Invite not found", 404);
    return { success: true, accepted: true, group: true };
  }

  const conversation = await conversationRow(ctx, conversationId);
  if (isFailure(conversation)) return conversation;
  if (!conversation) return failure(NOT_FOUND, 404);
  const group = !!conversation.is_group;
  if (conversation.is_accepted) return { success: true, accepted: true, group };
  if (conversation.initiated_by === ctx.userId) {
    return failure("The sender can't accept their own request", 403);
  }

  const { data, error } = await ctx.supabase
    .from("conversations")
    .update({ is_accepted: true })
    .eq("id", conversationId)
    .select("id");
  if (error) {
    console.error("Error accepting message request:", error);
    return failure("Failed to accept the request", 500);
  }
  if (!data || data.length === 0) return failure(NOT_FOUND, 404);
  return { success: true, accepted: true, group };
}

/**
 * Decline a pending request. A group invite removes you from the group (it
 * carries on for everyone else). A 1:1 request deletes the conversation;
 * its messages go with it. Only the person asked can decline, and only
 * while it's still a request.
 */
export async function declineRequest(
  ctx: WriteContext,
  conversationId: string,
): Promise<ConversationResult<{ declined: true; group: boolean }>> {
  const membership = await membershipOf(ctx, conversationId);
  if (isFailure(membership)) return membership;
  if (!membership) return failure(NOT_FOUND, 404);

  if (membership.status === "pending") {
    const { error } = await ctx.supabase
      .from("conversation_participants")
      .delete()
      .eq("conversation_id", conversationId)
      .eq("user_id", ctx.userId);
    if (error) {
      console.error("Error declining group invite:", error);
      return failure("Failed to decline the invite", 500);
    }
    return { success: true, declined: true, group: true };
  }

  const conversation = await conversationRow(ctx, conversationId);
  if (isFailure(conversation)) return conversation;
  if (!conversation) return failure(NOT_FOUND, 404);
  if (conversation.is_accepted) return failure("This conversation isn't a request", 400);
  if (conversation.initiated_by === ctx.userId) {
    return failure("The sender can't decline their own request", 403);
  }

  const { data, error } = await ctx.supabase
    .from("conversations")
    .delete()
    .eq("id", conversationId)
    .select("id");
  if (error) {
    console.error("Error declining message request:", error);
    return failure("Failed to decline the request", 500);
  }
  if (!data || data.length === 0) return failure(NOT_FOUND, 404);
  return { success: true, declined: true, group: false };
}

/**
 * Mute a conversation you're in, for `hours` or until unmuted. Muting again
 * replaces the earlier mute (as on the web).
 */
export async function muteConversation(
  ctx: WriteContext,
  conversationId: string,
  hours?: number,
): Promise<ConversationResult<{ muted: true; mutedUntil: string | null }>> {
  if (hours !== undefined && (!Number.isFinite(hours) || hours <= 0 || hours > MAX_MUTE_HOURS)) {
    return failure(`hours must be between 1 and ${MAX_MUTE_HOURS}`, 400);
  }
  const membership = await membershipOf(ctx, conversationId);
  if (isFailure(membership)) return membership;
  if (!membership) return failure(NOT_FOUND, 404);

  const mutedUntil = hours ? new Date(Date.now() + hours * 60 * 60 * 1000).toISOString() : null;
  const { error } = await ctx.supabase.from("muted_conversations").upsert(
    { user_id: ctx.userId, conversation_id: conversationId, muted_until: mutedUntil },
    { onConflict: "user_id,conversation_id" },
  );
  if (error) {
    console.error("Error muting conversation:", error);
    return failure("Failed to mute conversation", 500);
  }
  return { success: true, muted: true, mutedUntil };
}

/** Unmute: removes only your own mute. Unmuting what isn't muted is fine. */
export async function unmuteConversation(
  ctx: WriteContext,
  conversationId: string,
): Promise<ConversationResult<{ muted: false }>> {
  const { error } = await ctx.supabase
    .from("muted_conversations")
    .delete()
    .eq("user_id", ctx.userId)
    .eq("conversation_id", conversationId);
  if (error) {
    console.error("Error unmuting conversation:", error);
    return failure("Failed to unmute conversation", 500);
  }
  return { success: true, muted: false };
}

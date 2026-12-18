import { createAdminClient } from "@/utils/supabase/admin";
import { rpcAs } from "@/lib/server/act-as";
import { after } from "next/server";
import { checkCanWrite, failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";
import { MAX_MUTE_HOURS } from "@/lib/server/relationships";
import { pushGroupInvites } from "@/lib/push/events";

/**
 * Message requests (accept, decline), leaving and inviting into a group
 * (F.25, migration 024) and muting a conversation, shared by
 * the web's server actions (src/actions/conversation-actions.ts,
 * conversation-mute-actions.ts) and the JSON routes
 * (POST /api/conversations/:id/accept|decline|leave|members, PUT/DELETE
 * /api/conversations/:id/mute). Reads go through the user's
 * client; writes use the service role (migration 034), so who may change
 * what is checked here. Callers check who is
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
    const { data, error } = await createAdminClient()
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
  // Someone who left can still see their row, but has nothing to accept.
  if (membership.status && membership.status !== "accepted") return failure(NOT_FOUND, 404);
  if (conversation.initiated_by === ctx.userId) {
    return failure("The sender can't accept their own request", 403);
  }

  const { data, error } = await createAdminClient()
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
    const { error } = await createAdminClient()
      .from("conversation_participants")
      .delete()
      .eq("conversation_id", conversationId)
      .eq("user_id", ctx.userId)
      .eq("status", "pending");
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

  const { data, error } = await createAdminClient()
    .from("conversations")
    .delete()
    .eq("id", conversationId)
    // Not if it was accepted a moment ago (on another device).
    .eq("is_accepted", false)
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
  const { error } = await createAdminClient().from("muted_conversations").upsert(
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
  const { error } = await createAdminClient()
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The database's refusal as a response (leave_group, invite_to_group). */
function rpcFailure(error: { code?: string; message?: string }, fallback: string): WriteFailure {
  if (error.code === "P0002") return failure(NOT_FOUND, 404);
  if (error.code === "22023") return failure(error.message || fallback, 400);
  if (error.code === "42501") return failure(error.message || "You can't do that", 403);
  console.error("[conversations]", fallback, error);
  return failure(fallback, 500);
}

/**
 * Leave a group chat (leave_group). The others see "<name> left"; you get
 * nothing more from it (no messages, no pushes) and can only come back
 * through a new invite you accept. 1:1 chats can't be left: they keep
 * Delete.
 */
export async function leaveGroup(
  ctx: WriteContext,
  conversationId: string,
): Promise<ConversationResult<{ left: true }>> {
  const blocked = await checkCanWrite(ctx.userId);
  if (blocked) return blocked;
  const { error } = await rpcAs(ctx.userId, "leave_group", { p_conversation_id: conversationId });
  if (error) return rpcFailure(error, "Couldn't leave the group. Please try again.");
  return { success: true, left: true };
}

/**
 * Invite someone into a group you're in (invite_to_group; "Add people").
 * Always an invite they accept (migration 025), after the usual message
 * rules (blocks, who can message them); a group holds 50 people. Once they
 * accept, the group sees "<inviter> added <name>". Someone already invited
 * or in the group is left as they are. They get the invite push.
 */
export async function inviteToGroup(
  ctx: WriteContext,
  conversationId: string,
  userId: unknown,
): Promise<ConversationResult<{ status: "pending" | "accepted" }>> {
  if (typeof userId !== "string" || !UUID_RE.test(userId)) return failure("userId must be a user id", 400);
  const blocked = await checkCanWrite(ctx.userId);
  if (blocked) return blocked;
  const { data, error } = await rpcAs(ctx.userId, "invite_to_group", {
    p_conversation_id: conversationId,
    p_user_id: userId,
  });
  if (error) return rpcFailure(error, "Couldn't send the invite. Please try again.");
  const status = data === "accepted" ? "accepted" : "pending";
  if (status === "pending") after(() => pushGroupInvites(ctx.userId, conversationId, userId));
  return { success: true, status };
}

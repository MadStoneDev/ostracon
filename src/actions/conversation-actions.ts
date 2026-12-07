"use server";

import { createClient } from "@/utils/supabase/server";
import { after } from "next/server";
import { pushGroupInvites } from "@/lib/push/events";
import { messageRateLimiter } from "@/utils/rate-limit";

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
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Not authenticated" };
  }

  // Rate limit
  const { success: allowed } = await messageRateLimiter.limit(user.id);
  if (!allowed) {
    return { success: false, error: "Too many requests. Please slow down." };
  }

  // Validate participants
  if (!participantIds || participantIds.length === 0) {
    return { success: false, error: "At least one participant is required" };
  }

  // Prevent self-only conversations
  const otherParticipants = Array.from(
    new Set(participantIds.filter((id) => id !== user.id)),
  );
  if (otherParticipants.length === 0) {
    return {
      success: false,
      error: "You must include at least one other participant",
    };
  }

  // A group needs 3 or more people (you plus 2). With only one other person
  // it is a 1:1 chat and follows the normal message-request rules; the
  // database enforces the same rule (migration 002_dm_safety).
  if (isGroup && otherParticipants.length < 2) {
    isGroup = false;
    title = undefined;
  }
  if (!isGroup && otherParticipants.length > 1) {
    return {
      success: false,
      error: "Start a group chat to message more than one person",
    };
  }

  // Block enforcement: reject if anyone involved is on a mutual block edge.
  // If A blocked B, neither can start or be added to a conversation together.
  const { data: blocks } = await supabase
    .from("blocked_users")
    .select("blocker_id, blocked_id")
    .or(
      `and(blocker_id.eq.${user.id},blocked_id.in.(${otherParticipants.join(",")})),` +
        `and(blocked_id.eq.${user.id},blocker_id.in.(${otherParticipants.join(",")}))`,
    );
  if (blocks && blocks.length > 0) {
    return {
      success: false,
      error: "You can't start a conversation with someone you've blocked or been blocked by.",
    };
  }

  // Respect each person's "allow messages" setting, for 1:1s and groups.
  // message_permission() is the same check the database makes when the
  // participants are added (migration 003_group_requests):
  //   'none'           -> they don't accept messages
  //   'followers_only' -> they only accept people they follow
  //   'blocked'        -> a block either way (caught above too)
  const permissions = await Promise.all(
    otherParticipants.map(async (id) => {
      const { data, error } = await supabase.rpc("message_permission", {
        p_user_id: id,
      });
      if (error) console.error("Error checking message permission:", error);
      return { id, permission: (data as string | null) ?? "none" };
    }),
  );
  const refused = permissions.filter(
    (p) => p.permission !== "ok" && p.permission !== "follows_you",
  );

  if (refused.length > 0) {
    if (refused.some((p) => p.permission === "blocked")) {
      return {
        success: false,
        error: "You can't start a conversation with someone you've blocked or been blocked by.",
      };
    }
    if (!isGroup) {
      return {
        success: false,
        error:
          refused[0].permission === "followers_only"
            ? "Only users this person follows can message them."
            : "This user isn't accepting messages.",
      };
    }
    const { data: names } = await supabase
      .from("profiles")
      .select("id, username")
      .in(
        "id",
        refused.map((p) => p.id),
      );
    const list = refused
      .map((p) => {
        const username = names?.find((n) => n.id === p.id)?.username;
        return username ? `@${username}` : "someone";
      })
      .join(", ");
    return {
      success: false,
      error: `Can't add ${list}: they only accept messages from people they follow, or not at all. Remove them to start the group.`,
    };
  }

  // For non-group chats, check if a conversation already exists
  if (!isGroup && otherParticipants.length === 1) {
    const { data: existingConversations } = await supabase
      .from("conversations")
      .select(
        `
        id,
        conversation_participants!inner (user_id)
      `,
      )
      .eq("is_group", false);

    if (existingConversations) {
      const existingConversation = existingConversations.find((conv) => {
        const pIds = (conv.conversation_participants as { user_id: string }[]).map(
          (p) => p.user_id,
        );
        return (
          pIds.length === 2 &&
          pIds.includes(user.id) &&
          pIds.includes(otherParticipants[0])
        );
      });

      if (existingConversation) {
        return { success: true, data: { id: existingConversation.id } };
      }
    }
  }

  // The database decides acceptance; the client can't choose it.
  //   1:1: a request unless the other person follows you.
  //   Group: each person you add gets their own pending invite unless they
  //   follow you; they don't see the group's messages until they accept.
  // Create the conversation
  const { data: conversation, error: conversationError } = await supabase
    .from("conversations")
    .insert({
      title: isGroup ? title || null : null,
      is_group: isGroup,
      last_message_at: new Date().toISOString(),
      initiated_by: user.id,
    })
    .select("id")
    .single();

  if (conversationError || !conversation) {
    console.error("Error creating conversation:", conversationError);
    return { success: false, error: "Failed to create conversation" };
  }

  // Add participants (include current user)
  const allParticipantIds = [user.id, ...otherParticipants];
  const participants = allParticipantIds.map((id) => ({
    conversation_id: conversation.id,
    user_id: id,
  }));

  const { error: participantsError } = await supabase
    .from("conversation_participants")
    .insert(participants);

  if (participantsError) {
    // Clean up the conversation we just created (allowed while it has no
    // participants; a failed insert adds none).
    await supabase.from("conversations").delete().eq("id", conversation.id);
    if (participantsError.code === "42501") {
      // A permission check in the database refused someone (e.g. their
      // settings changed since the check above).
      return {
        success: false,
        error: "Someone in this chat isn't accepting messages from you.",
      };
    }
    console.error("Error adding participants:", participantsError);
    return { success: false, error: "Failed to add participants" };
  }

  // People added to a group who don't follow the creator get a pending
  // invite: push them (a 1:1 request is pushed with its first message).
  if (isGroup) {
    const conversationId = conversation.id;
    after(() => pushGroupInvites(user.id, conversationId));
  }

  return { success: true, data: { id: conversation.id } };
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

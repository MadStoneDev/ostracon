"use server";

import { createClient } from "@/utils/supabase/server";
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

  // Respect the recipient's "allow messages" setting (1:1 chats only).
  // 'none' → refuse; 'followers' → only if they follow the sender.
  if (otherParticipants.length === 1) {
    const targetId = otherParticipants[0];
    // Settings are owner-only; this RPC exposes just allow_messages.
    const { data: allowMessages } = await supabase.rpc("get_allow_messages", {
      p_user_id: targetId,
    });

    const allow = (allowMessages as string | null) ?? "followers";

    if (allow === "none") {
      return {
        success: false,
        error: "This user isn't accepting messages.",
      };
    }
    if (allow === "followers") {
      const { data: followLink } = await supabase
        .from("follows")
        .select("follower_id")
        .eq("follower_id", targetId)
        .eq("following_id", user.id)
        .maybeSingle();
      if (!followLink) {
        return {
          success: false,
          error: "Only users this person follows can message them.",
        };
      }
    }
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

  // Determine whether this conversation needs acceptance from the other side.
  // 1:1 chats from strangers (not followed by the recipient) start as requests;
  // groups of 3+ and chats initiated toward a user who follows you are
  // auto-accepted. The database decides: every conversation a user inserts
  // starts unaccepted and is accepted when the participant rows meet these
  // rules; only a non-initiator participant can accept later. The value sent
  // here is a hint only.
  let isAccepted = true;
  if (!isGroup && otherParticipants.length === 1) {
    const targetId = otherParticipants[0];
    const { data: followsBack } = await supabase
      .from("follows")
      .select("follower_id")
      .eq("follower_id", targetId)
      .eq("following_id", user.id)
      .maybeSingle();
    isAccepted = !!followsBack;
  }

  // Create the conversation
  const { data: conversation, error: conversationError } = await supabase
    .from("conversations")
    .insert({
      title: isGroup ? title || null : null,
      is_group: isGroup,
      last_message_at: new Date().toISOString(),
      initiated_by: user.id,
      is_accepted: isAccepted,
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
    console.error("Error adding participants:", participantsError);
    // Clean up the conversation we just created
    await supabase.from("conversations").delete().eq("id", conversation.id);
    return { success: false, error: "Failed to add participants" };
  }

  return { success: true, data: { id: conversation.id } };
}

/**
 * Accept a pending message request. Only participants other than the
 * initiator may accept.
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
    .select("user_id")
    .eq("conversation_id", conversationId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!membership) return { success: false, error: "Not a participant" };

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
 * Decline a pending request: delete the conversation. Any sent messages
 * cascade via FK.
 */
export async function declineMessageRequest(
  conversationId: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Not authenticated" };

  const { data: membership } = await supabase
    .from("conversation_participants")
    .select("user_id")
    .eq("conversation_id", conversationId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!membership) return { success: false, error: "Not a participant" };

  const { error } = await supabase
    .from("conversations")
    .delete()
    .eq("id", conversationId);
  if (error) return { success: false, error: error.message };

  return { success: true };
}

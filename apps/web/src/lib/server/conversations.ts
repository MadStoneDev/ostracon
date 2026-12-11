import { after } from "next/server";
import { pushGroupInvites } from "@/lib/push/events";
import { failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";
import { personName } from "@ostracon/shared/display-name";
import { GROUP_MAX_MEMBERS } from "@ostracon/shared/inbox";

/**
 * Starting a chat or group, shared by the web's createConversation action
 * (src/actions/conversation-actions.ts) and POST /api/conversations. Runs as
 * the user (RLS and the database's message_permission checks apply).
 * Callers check who is asking and the message rate limit. Server only.
 */

/** Most people you can add when starting a group (besides you): a group holds 50 (migration 025). */
export const MAX_GROUP_INVITES = GROUP_MAX_MEMBERS - 1;
export const MAX_GROUP_TITLE_LENGTH = 100;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type StartConversationResult =
  | { success: true; id: string; existing: boolean }
  | WriteFailure;

export async function startConversation(
  ctx: WriteContext,
  input: { participantIds: unknown; title?: unknown; isGroup?: unknown },
): Promise<StartConversationResult> {
  const { supabase } = ctx;
  const user = { id: ctx.userId };

  const participantIds = input.participantIds;
  if (!Array.isArray(participantIds) || participantIds.length === 0) {
    return failure("At least one participant is required", 400);
  }
  if (!participantIds.every((id) => typeof id === "string" && UUID_RE.test(id))) {
    return failure("participantIds must be user ids", 400);
  }
  if (input.title !== undefined && input.title !== null && typeof input.title !== "string") {
    return failure("title must be text", 400);
  }
  let title = typeof input.title === "string" ? input.title.trim() || undefined : undefined;
  if (title && title.length > MAX_GROUP_TITLE_LENGTH) {
    return failure(`Group names can be up to ${MAX_GROUP_TITLE_LENGTH} characters`, 400);
  }
  let isGroup = input.isGroup === true;

  // Prevent self-only conversations
  const otherParticipants = Array.from(
    new Set((participantIds as string[]).filter((id) => id !== user.id)),
  );
  if (otherParticipants.length === 0) {
    return failure("You must include at least one other participant", 400);
  }
  if (otherParticipants.length > MAX_GROUP_INVITES) {
    return failure(`A group can start with up to ${MAX_GROUP_INVITES} other people`, 400);
  }

  // A group needs 3 or more people (you plus 2). With only one other person
  // it is a 1:1 chat and follows the normal message-request rules; the
  // database enforces the same rule (migration 002_dm_safety).
  if (isGroup && otherParticipants.length < 2) {
    isGroup = false;
    title = undefined;
  }
  if (!isGroup && otherParticipants.length > 1) {
    return failure("Start a group chat to message more than one person", 400);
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
    return failure("You can't start a conversation with someone you've blocked or been blocked by.", 403);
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
      return failure("You can't start a conversation with someone you've blocked or been blocked by.", 403);
    }
    if (!isGroup) {
      return failure(
        refused[0].permission === "followers_only"
          ? "Only users this person follows can message them."
          : "This user isn't accepting messages.",
        403,
      );
    }
    const { data: names } = await supabase
      .from("profiles")
      .select("id, username, display_name")
      .in(
        "id",
        refused.map((p) => p.id),
      );
    const list = refused
      .map((p) => {
        const n = names?.find((row) => row.id === p.id);
        return n ? personName(n.display_name, n.username) : "someone";
      })
      .join(", ");
    return failure(
      `Can't add ${list}: they only accept messages from people they follow, or not at all. Remove them to start the group.`,
      403,
    );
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
        return { success: true, id: existingConversation.id as string, existing: true };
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
    return failure("Failed to create conversation", 500);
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
      return failure("Someone in this chat isn't accepting messages from you.", 403);
    }
    console.error("Error adding participants:", participantsError);
    return failure("Failed to add participants", 500);
  }

  // People added to a group who don't follow the creator get a pending
  // invite: push them (a 1:1 request is pushed with its first message).
  if (isGroup) {
    const conversationId = conversation.id;
    after(() => pushGroupInvites(user.id, conversationId));
  }

  return { success: true, id: conversation.id as string, existing: false };
}

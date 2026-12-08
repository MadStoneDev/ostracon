"use server";

import { createClient } from "@/utils/supabase/server";
import { messageRateLimiter } from "@/utils/rate-limit";
import {
  isMessageReactionKey,
  toggleStoredReaction,
} from "@/lib/messages/message-reactions";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ActionResult<T = null> = {
  success: boolean;
  error?: string;
  data?: T;
};

/**
 * Toggle one of the message reactions (src/lib/messages/message-reactions.ts)
 * on a message, by key ("hug"). Old emoji for the same reaction go with it.
 */
export async function toggleMessageReaction(
  messageId: string,
  key: string,
): Promise<ActionResult<{ emojis: string[] }>> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Not authenticated" };
  }

  if (!isMessageReactionKey(key)) {
    return { success: false, error: "Unknown reaction" };
  }

  // Rate limit
  const { success: allowed } = await messageRateLimiter.limit(user.id);
  if (!allowed) {
    return { success: false, error: "Too many requests. Please slow down." };
  }

  if (typeof messageId !== "string" || !UUID_RE.test(messageId)) {
    return { success: false, error: "Message not found" };
  }

  // Only accepted members of the message's conversation can react (pending
  // group invitees and outsiders can't). The database enforces the same
  // (message_reactions policies, migration 004).
  const { data: canReact, error: canReactError } = await supabase.rpc(
    "can_react_to_message",
    { p_message_id: messageId },
  );
  if (canReactError) {
    console.error("Error checking reaction permission:", canReactError);
    return { success: false, error: "Failed to update reaction" };
  }
  if (canReact !== true) {
    return { success: false, error: "Message not found" };
  }

  const { data: existing } = await supabase
    .from("message_reactions")
    .select("emojis")
    .eq("message_id", messageId)
    .eq("user_id", user.id)
    .maybeSingle();

  const next = toggleStoredReaction(existing?.emojis ?? [], key);

  if (existing && next.length === 0) {
    const { error } = await supabase
      .from("message_reactions")
      .delete()
      .eq("message_id", messageId)
      .eq("user_id", user.id);
    if (error) {
      console.error("Error removing message reaction:", error);
      return { success: false, error: "Failed to remove reaction" };
    }
    return { success: true, data: { emojis: [] } };
  }

  const { error } = existing
    ? await supabase
        .from("message_reactions")
        .update({ emojis: next })
        .eq("message_id", messageId)
        .eq("user_id", user.id)
    : await supabase.from("message_reactions").insert({
        message_id: messageId,
        user_id: user.id,
        emojis: next,
      });

  if (error) {
    console.error("Error saving message reaction:", error);
    return { success: false, error: "Failed to update reaction" };
  }

  return { success: true, data: { emojis: next } };
}

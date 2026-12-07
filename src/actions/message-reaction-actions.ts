"use server";

import { createClient } from "@/utils/supabase/server";
import { messageRateLimiter } from "@/utils/rate-limit";
import { isValidEmoji } from "@/utils/validation";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ActionResult<T = null> = {
  success: boolean;
  error?: string;
  data?: T;
};

export async function toggleMessageReaction(
  messageId: string,
  emoji: string,
): Promise<ActionResult<{ emojis: string[] }>> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Not authenticated" };
  }

  if (!isValidEmoji(emoji)) {
    return { success: false, error: "Invalid emoji" };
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

  // Get existing reaction row
  const { data: existing } = await supabase
    .from("message_reactions")
    .select("emojis")
    .eq("message_id", messageId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (existing) {
    const currentEmojis: string[] = existing.emojis || [];
    const emojiIndex = currentEmojis.indexOf(emoji);

    if (emojiIndex >= 0) {
      // Remove emoji
      currentEmojis.splice(emojiIndex, 1);
    } else {
      // Add emoji
      currentEmojis.push(emoji);
    }

    if (currentEmojis.length === 0) {
      // Delete row if no emojis left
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
    } else {
      // Update emojis array
      const { error } = await supabase
        .from("message_reactions")
        .update({ emojis: currentEmojis })
        .eq("message_id", messageId)
        .eq("user_id", user.id);

      if (error) {
        console.error("Error updating message reaction:", error);
        return { success: false, error: "Failed to update reaction" };
      }

      return { success: true, data: { emojis: currentEmojis } };
    }
  } else {
    // Insert new row
    const { error } = await supabase.from("message_reactions").insert({
      message_id: messageId,
      user_id: user.id,
      emojis: [emoji],
    });

    if (error) {
      console.error("Error adding message reaction:", error);
      return { success: false, error: "Failed to add reaction" };
    }

    return { success: true, data: { emojis: [emoji] } };
  }
}

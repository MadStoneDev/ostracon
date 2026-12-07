"use server";

import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { messageRateLimiter, writeRateLimiter } from "@/utils/rate-limit";
import { moderateText } from "@/utils/text-moderation";
import {
  MAX_REPORT_DETAILS_LENGTH,
  isMessageReportReason,
  validateOutgoingMessage,
} from "@/lib/messages/message-rules";

type ActionResult<T = null> = {
  success: boolean;
  error?: string;
  data?: T;
};

export type SentMessage = {
  id: string;
  conversation_id: string;
  content: string | null;
  created_at: string;
  sender_id: string | null;
  message_type: string;
  media_url: string | null;
  media_type: string | null;
  is_deleted: boolean | null;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Send a direct message. Runs on the server so the Valkey "message" rate limit
 * (30/min) and text moderation apply. The insert uses the caller's session, so
 * the messages RLS policies, the block trigger and the database rate/length
 * backstops (migration 002_dm_safety) still apply.
 *
 * Harmful text is sent (moderation flags, it doesn't remove) and queued in
 * message_reports as an auto-flag for staff.
 */
export async function sendMessage(
  conversationId: string,
  input: {
    content: string | null;
    messageType: string;
    mediaUrl?: string | null;
  },
): Promise<ActionResult<SentMessage>> {
  if (typeof conversationId !== "string" || !UUID_RE.test(conversationId)) {
    return { success: false, error: "Conversation not found" };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Not authenticated" };

  const { success: allowed } = await messageRateLimiter.limit(user.id);
  if (!allowed) {
    return {
      success: false,
      error: "You're sending messages too quickly. Please wait a moment.",
    };
  }

  const validated = validateOutgoingMessage(input ?? { content: null, messageType: "" }, {
    userId: user.id,
    r2PublicUrl: process.env.NEXT_PUBLIC_R2_PUBLIC_URL ?? "",
  });
  if (!validated.ok) return { success: false, error: validated.error };
  const msg = validated.message;

  const textMod = msg.content ? moderateText(msg.content) : null;

  const { data: inserted, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: conversationId,
      sender_id: user.id,
      content: msg.content,
      message_type: msg.messageType,
      media_url: msg.mediaUrl,
      media_type: msg.mediaType,
    })
    .select(
      "id, conversation_id, content, created_at, sender_id, message_type, media_url, media_type, is_deleted",
    )
    .single();

  if (error || !inserted) {
    return { success: false, error: sendErrorMessage(error) };
  }

  if (textMod?.flagged) {
    await queueAutoFlag(inserted as SentMessage, textMod.reasons, textMod.riskLevel);
  }

  return { success: true, data: inserted as SentMessage };
}

function sendErrorMessage(
  error: { code?: string; message?: string } | null,
): string {
  if (!error) return "Failed to send message";
  if (error.message?.startsWith("Message blocked")) {
    return "You can't message this person.";
  }
  if (error.code === "54000") {
    return "You're sending messages too quickly. Please wait a moment.";
  }
  if (error.code === "42501") {
    return "You can't send messages in this conversation.";
  }
  if (error.code === "23514") {
    return "That message is too long.";
  }
  console.error("Error sending message:", error);
  return "Failed to send message";
}

/**
 * Queue a message the text moderation flagged. Users can't insert into
 * message_reports, so this uses the service role; a failure is logged and
 * never blocks the send.
 */
async function queueAutoFlag(
  message: SentMessage,
  reasons: string[],
  riskLevel: string,
) {
  try {
    const { error } = await createAdminClient().from("message_reports").insert({
      message_id: message.id,
      conversation_id: message.conversation_id,
      reporter_id: null,
      reported_user_id: message.sender_id,
      source: "auto",
      reason: `Auto-flag: ${reasons.join(", ") || "text moderation"}`,
      message_content: message.content,
      message_type: message.message_type,
      media_url: message.media_url,
      message_created_at: message.created_at,
      risk_level: riskLevel,
    });
    if (error) console.error("[messages] auto-flag insert failed:", error);
  } catch (error) {
    console.error("[messages] auto-flag insert failed:", error);
  }
}

/**
 * Report one message to the site moderators. The database copies the message
 * into the report (report_message), so it survives the message or
 * conversation being deleted.
 */
export async function reportMessage(
  messageId: string,
  reason: string,
  details?: string,
): Promise<ActionResult> {
  if (typeof messageId !== "string" || !UUID_RE.test(messageId)) {
    return { success: false, error: "Message not found" };
  }
  if (!isMessageReportReason(reason)) {
    return { success: false, error: "Choose a reason" };
  }
  const trimmed = (details ?? "").trim();
  if (trimmed.length > MAX_REPORT_DETAILS_LENGTH) {
    return {
      success: false,
      error: `Details must be ${MAX_REPORT_DETAILS_LENGTH} characters or less`,
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Not authenticated" };

  const { success: allowed } = await writeRateLimiter.limit(user.id);
  if (!allowed) {
    return { success: false, error: "Too many requests. Please slow down." };
  }

  const { error } = await supabase.rpc("report_message", {
    p_message_id: messageId,
    p_reason: reason,
    p_details: trimmed || null,
  });

  if (error) {
    if (error.code === "23505") {
      return { success: false, error: "You've already reported this message" };
    }
    if (error.code === "P0002") {
      return { success: false, error: "Message not found" };
    }
    if (error.code === "42501") {
      return { success: false, error: "You can't report this message" };
    }
    console.error("Error reporting message:", error);
    return { success: false, error: "Failed to report message" };
  }

  return { success: true };
}

/** Soft-delete one of your own messages. */
export async function deleteMessage(messageId: string): Promise<ActionResult> {
  if (typeof messageId !== "string" || !UUID_RE.test(messageId)) {
    return { success: false, error: "Message not found" };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Not authenticated" };

  const { data, error } = await supabase
    .from("messages")
    .update({ is_deleted: true })
    .eq("id", messageId)
    .eq("sender_id", user.id)
    .eq("is_deleted", false)
    .select("id");

  if (error) {
    console.error("Error deleting message:", error);
    return { success: false, error: "Failed to delete message" };
  }
  if (!data || data.length === 0) {
    return { success: false, error: "Message not found" };
  }
  return { success: true };
}

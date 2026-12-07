"use server";

import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { after } from "next/server";
import { pushNewMessage, pushStaffPriorityReport } from "@/lib/push/events";
import { messageRateLimiter, writeRateLimiter } from "@/utils/rate-limit";
import { moderateText } from "@/utils/text-moderation";
import {
  MAX_REPORT_DETAILS_LENGTH,
  isMessageReportReason,
  validateOutgoingMessage,
} from "@/lib/messages/message-rules";
import { createDmClassifier } from "@/lib/messages/dm-safety";
import {
  BLOCK_EXPLANATIONS,
  DM_SAFETY_TERMS,
} from "@/lib/messages/dm-safety-terms";

type ActionResult<T = null> = {
  success: boolean;
  error?: string;
  data?: T;
};

export type SendMessageResult = ActionResult<SentMessage> & {
  /** The message had self-harm language: show the sender crisis resources. */
  showCrisisResources?: boolean;
  /** Why the message wasn't sent, when the DM safety check blocked it. */
  blocked?: "threat" | "slur";
};

const classifyDirectMessage = createDmClassifier(DM_SAFETY_TERMS);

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
 * backstops (migrations 002 and 003) still apply.
 *
 * DM safety tiers (word lists in src/lib/messages/dm-safety-terms.ts):
 *   - threats and slurs are not sent; the sender gets a plain explanation
 *   - self-harm language is sent, queued in message_reports at 'critical'
 *     (top of /admin/reports), and the sender is shown crisis resources
 *   - anything else is sent; other harmful text is auto-flagged as before
 */
export async function sendMessage(
  conversationId: string,
  input: {
    content: string | null;
    messageType: string;
    mediaUrl?: string | null;
  },
): Promise<SendMessageResult> {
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

  const safety = classifyDirectMessage(msg.content);

  if (safety.blocked) {
    // Not sent. Every blocked message is logged for staff (blocked_dm_attempts,
    // migration 004); 3+ in 24 hours puts the sender in /admin/reports. The
    // conversation id is only recorded for a conversation the sender is
    // really in (these writes use the service role, so RLS won't check it).
    const { data: isMember } = await supabase.rpc(
      "is_active_conversation_participant",
      { p_conversation_id: conversationId },
    );
    await logBlockedMessage({
      senderId: user.id,
      conversationId: isMember === true ? conversationId : null,
      category: safety.blocked,
      content: msg.content ?? "",
      selfHarm: safety.selfHarm,
    });
    // Self-harm language in a blocked message also reaches the report queue
    // at top priority, since nothing else will.
    if (safety.selfHarm && isMember === true) {
      await queueAutoFlag({
        message: {
          id: null,
          conversation_id: conversationId,
          sender_id: user.id,
          content: msg.content,
          message_type: msg.messageType,
          media_url: msg.mediaUrl,
          created_at: null,
        },
        reason: "self_harm",
        details: `Not sent: blocked as a ${safety.blocked}. Contains self-harm language.`,
        riskLevel: "critical",
      });
    }
    return {
      success: false,
      error: BLOCK_EXPLANATIONS[safety.blocked],
      blocked: safety.blocked,
      showCrisisResources: safety.selfHarm,
    };
  }

  const textMod =
    msg.content && !safety.selfHarm ? moderateText(msg.content) : null;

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

  const sent = inserted as SentMessage;

  // Push the other members (or the recipient of a request), after the
  // response; settings, mutes and batching apply (src/lib/push).
  after(() => pushNewMessage(user.id, conversationId));

  if (safety.selfHarm) {
    await queueAutoFlag({
      message: sent,
      reason: "self_harm",
      details: "Self-harm language. The sender was shown crisis resources.",
      riskLevel: "critical",
    });
  } else if (textMod?.flagged) {
    await queueAutoFlag({
      message: sent,
      reason: `Auto-flag: ${textMod.reasons.join(", ") || "text moderation"}`,
      riskLevel: textMod.riskLevel,
    });
  }

  return { success: true, data: sent, showCrisisResources: safety.selfHarm };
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
 * Log a DM the safety check refused. Users can't read or write
 * blocked_dm_attempts, so this uses the service role; a failure is logged and
 * never changes what the sender sees.
 */
async function logBlockedMessage(entry: {
  senderId: string;
  conversationId: string | null;
  category: "threat" | "slur";
  content: string;
  selfHarm: boolean;
}) {
  try {
    const { error } = await createAdminClient()
      .from("blocked_dm_attempts")
      .insert({
        sender_id: entry.senderId,
        conversation_id: entry.conversationId,
        category: entry.category,
        content: entry.content,
        self_harm: entry.selfHarm,
      });
    if (error) {
      console.error("[messages] blocked DM log failed:", error);
      return;
    }
    // A sender reaching 3 blocks in 24 hours with a threat among them is top
    // priority in /admin/reports: tell staff once per day per sender.
    if (entry.category === "threat") {
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { count } = await createAdminClient()
        .from("blocked_dm_attempts")
        .select("id", { count: "exact", head: true })
        .eq("sender_id", entry.senderId)
        .is("reviewed_at", null)
        .gte("created_at", since);
      if ((count ?? 0) >= 3) {
        after(() =>
          pushStaffPriorityReport({
            title: "Repeated threats in DMs",
            body: "A sender keeps trying to send threats. Open /admin/reports.",
            dedupeKey: `dmblocks:${entry.senderId}:${since.slice(0, 10)}`,
          }),
        );
      }
    }
  } catch (error) {
    console.error("[messages] blocked DM log failed:", error);
  }
}

/**
 * Queue a message for staff. Users can't insert into message_reports, so this
 * uses the service role; a failure is logged and never blocks the send.
 * message.id is null for a message that was blocked and never stored.
 */
async function queueAutoFlag({
  message,
  reason,
  details,
  riskLevel,
}: {
  message: Pick<
    SentMessage,
    "conversation_id" | "sender_id" | "content" | "message_type" | "media_url"
  > & { id: string | null; created_at: string | null };
  reason: string;
  details?: string;
  riskLevel: "low" | "medium" | "high" | "critical";
}) {
  try {
    const { error } = await createAdminClient().from("message_reports").insert({
      message_id: message.id,
      conversation_id: message.conversation_id,
      reporter_id: null,
      reported_user_id: message.sender_id,
      source: "auto",
      reason,
      details: details ?? null,
      message_content: message.content,
      message_type: message.message_type,
      media_url: message.media_url,
      message_created_at: message.created_at,
      risk_level: riskLevel,
    });
    if (error) {
      console.error("[messages] auto-flag insert failed:", error);
      return;
    }
    if (riskLevel === "critical") {
      after(() =>
        pushStaffPriorityReport({
          title: "Self-harm language in a DM",
          body: "Top priority. Open /admin/reports.",
          dedupeKey: `dm:${message.id ?? `${message.conversation_id}:${Date.now()}`}`,
        }),
      );
    }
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

  if (reason === "self_harm") {
    after(() =>
      pushStaffPriorityReport({
        title: "Message reported as self-harm",
        body: "Top priority. Open /admin/reports.",
        dedupeKey: `dmreport:${messageId}`,
      }),
    );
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

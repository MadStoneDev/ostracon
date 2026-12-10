import { after } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { pushNewMessage, pushStaffPriorityReport } from "@/lib/push/events";
import { messageRateLimiter } from "@/utils/rate-limit";
import { moderateText } from "@/utils/text-moderation";
import { validateOutgoingMessage } from "@ostracon/shared/message-rules";
import { r2PublicBases } from "@/lib/r2-url";
import { createDmClassifier } from "@/lib/messages/dm-safety";
import {
  BLOCK_EXPLANATIONS,
  DM_SAFETY_TERMS,
} from "@ostracon/shared/dm-safety-terms";
import { checkCanWrite, failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";

/**
 * Message writes, shared by the server actions (src/actions/message-actions.ts)
 * and the JSON API (src/app/api/conversations/[id]/messages,
 * src/app/api/messages/[id]). Users can't write messages directly since
 * migration 006: the server checks the sender is an accepted participant (as
 * the user, through RLS), runs the DM safety tiers, moderation and rate
 * limits, then writes with the service role. The database still applies the
 * block trigger, the per-sender rate backstop and the length limit. Server only.
 */

export type SentMessage = {
  id: string;
  conversation_id: string;
  content: string | null;
  created_at: string;
  sender_id: string | null;
  message_type: string;
  media_url: string | null;
  media_alt?: string | null;
  media_type: string | null;
  is_deleted: boolean | null;
};

export type SendMessageResult =
  | { success: true; data: SentMessage; showCrisisResources: boolean }
  | (WriteFailure & {
      /** The message had self-harm language: show the sender crisis resources. */
      showCrisisResources?: boolean;
      /** Why the message wasn't sent, when the DM safety check blocked it. */
      blocked?: "threat" | "slur";
    });

const classifyDirectMessage = createDmClassifier(DM_SAFETY_TERMS);

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Send a direct message. The Valkey "message" rate limit (30/min) and text
 * moderation apply here; the sender must be an accepted participant (checked
 * as the user). The insert uses the service role; the block trigger and the
 * database rate/length backstops (migrations 002 and 006) still apply.
 *
 * DM safety tiers (word lists in packages/shared/src/dm-safety-terms.ts):
 *   - threats and slurs are not sent; the sender gets a plain explanation
 *   - self-harm language is sent, queued in message_reports at 'critical'
 *     (top of /admin/reports), and the sender is shown crisis resources
 *   - anything else is sent; other harmful text is auto-flagged as before
 */
export async function sendDirectMessage(
  ctx: WriteContext,
  conversationId: string,
  input: {
    content: string | null;
    messageType: string;
    mediaUrl?: string | null;
    /** An image's alt text. */
    mediaAlt?: string | null;
  },
): Promise<SendMessageResult> {
  if (typeof conversationId !== "string" || !UUID_RE.test(conversationId)) {
    return failure("Conversation not found", 404);
  }

  const supabase = ctx.supabase;
  const user = { id: ctx.userId };

  const { success: allowed } = await messageRateLimiter.limit(user.id);
  if (!allowed) {
    return failure("You're sending messages too quickly. Please wait a moment.", 429);
  }

  const cannotWrite = await checkCanWrite(user.id);
  if (cannotWrite) return cannotWrite;

  const validated = validateOutgoingMessage(input ?? { content: null, messageType: "" }, {
    userId: user.id,
    r2PublicUrl: r2PublicBases(),
  });
  if (!validated.ok) return failure(validated.error, 400);
  const msg = validated.message;

  // The image's alt text is checked with the words (F.23).
  const checkedText = [msg.content, msg.mediaAlt].filter(Boolean).join("\n") || null;
  const safety = classifyDirectMessage(checkedText);

  // As the user: is this an accepted participant? (The insert policy used to
  // check this; the write below uses the service role.)
  const { data: isMember } = await supabase.rpc(
    "is_active_conversation_participant",
    { p_conversation_id: conversationId },
  );

  if (safety.blocked) {
    // Not sent. Every blocked message is logged for staff (blocked_dm_attempts,
    // migration 004); 3+ in 24 hours puts the sender in /admin/reports. The
    // conversation id is only recorded for a conversation the sender is
    // really in (these writes use the service role, so RLS won't check it).
    await logBlockedMessage({
      senderId: user.id,
      conversationId: isMember === true ? conversationId : null,
      category: safety.blocked,
      content: checkedText ?? "",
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
      ...failure(BLOCK_EXPLANATIONS[safety.blocked], 422),
      blocked: safety.blocked,
      showCrisisResources: safety.selfHarm,
    };
  }

  if (isMember !== true) {
    return failure("You can't send messages in this conversation.", 403);
  }

  const textMod =
    checkedText && !safety.selfHarm ? moderateText(checkedText) : null;

  const { data: inserted, error } = await createAdminClient()
    .from("messages")
    .insert({
      conversation_id: conversationId,
      sender_id: user.id,
      content: msg.content,
      message_type: msg.messageType,
      media_url: msg.mediaUrl,
      media_type: msg.mediaType,
      media_alt: msg.mediaAlt ?? null,
    })
    .select(
      "id, conversation_id, content, created_at, sender_id, message_type, media_url, media_type, media_alt, is_deleted",
    )
    .single();

  if (error || !inserted) {
    return sendFailure(error);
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

function sendFailure(
  error: { code?: string; message?: string } | null,
): WriteFailure {
  if (!error) return failure("Failed to send message", 500);
  if (error.message?.startsWith("Message blocked")) {
    return failure("You can't message this person.", 403);
  }
  if (error.code === "54000") {
    return failure("You're sending messages too quickly. Please wait a moment.", 429);
  }
  if (error.code === "42501") {
    return failure("You can't send messages in this conversation.", 403);
  }
  if (error.code === "23514") {
    return failure("That message is too long.", 400);
  }
  console.error("Error sending message:", error);
  return failure("Failed to send message", 500);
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


/** Soft-delete one of your own messages. */
export async function deleteOwnMessage(
  ctx: WriteContext,
  messageId: string,
): Promise<{ success: true } | WriteFailure> {
  if (typeof messageId !== "string" || !UUID_RE.test(messageId)) {
    return failure("Message not found", 404);
  }
  const { data, error } = await createAdminClient()
    .from("messages")
    .update({ is_deleted: true })
    .eq("id", messageId)
    .eq("sender_id", ctx.userId)
    .eq("is_deleted", false)
    .select("id");
  if (error) {
    console.error("Error deleting message:", error);
    return failure("Failed to delete message", 500);
  }
  if (!data || data.length === 0) return failure("Message not found", 404);
  return { success: true };
}

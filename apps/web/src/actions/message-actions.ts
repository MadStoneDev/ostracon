"use server";

import { reportMessageAs } from "@/lib/server/message-reports";
import { cookieWriteContext } from "@/lib/server/write-auth";
import {
  deleteOwnMessage,
  sendDirectMessage,
  type SentMessage,
} from "@/lib/server/messages";

type ActionResult<T = null> = {
  success: boolean;
  error?: string;
  data?: T;
};

export type { SentMessage };

export type SendMessageResult = ActionResult<SentMessage> & {
  /** The message had self-harm language: show the sender crisis resources. */
  showCrisisResources?: boolean;
  /** Why the message wasn't sent, when the DM safety check blocked it. */
  blocked?: "threat" | "slur";
};

/**
 * Send a direct message. The work (participant check, DM safety tiers,
 * moderation, rate limits, service-role write) is in src/lib/server/messages.ts,
 * shared with the JSON API.
 */
export async function sendMessage(
  conversationId: string,
  input: {
    content: string | null;
    messageType: string;
    mediaUrl?: string | null;
    /** An image's alt text. */
    mediaAlt?: string | null;
  },
): Promise<SendMessageResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const result = await sendDirectMessage(ctx, conversationId, input);
  if (result.success) {
    return { success: true, data: result.data, showCrisisResources: result.showCrisisResources };
  }
  return {
    success: false,
    error: result.error,
    blocked: result.blocked,
    showCrisisResources: result.showCrisisResources,
  };
}

/** Report one message to the site moderators (src/lib/server/message-reports.ts). */
export async function reportMessage(
  messageId: string,
  reason: string,
  details?: string,
): Promise<ActionResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const result = await reportMessageAs(ctx, messageId, reason, details);
  return result.success ? { success: true } : { success: false, error: result.error };
}

/** Soft-delete one of your own messages. */
export async function deleteMessage(messageId: string): Promise<ActionResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const result = await deleteOwnMessage(ctx, messageId);
  return result.success ? { success: true } : { success: false, error: result.error };
}

import { createAdminClient } from "@/utils/supabase/admin";
import { failure, type WriteFailure } from "@/lib/server/write-auth";
import { isUuid } from "@/lib/server/api-auth";

/**
 * Marking things read: conversations (POST /api/conversations/:id/read) and
 * notifications (POST /api/notifications/read and the web's actions). Only
 * ever your own rows. Callers check who is asking and the rate limit.
 * Server only.
 */

export const MAX_READ_IDS = 200;

export async function markConversationRead(
  userId: string,
  conversationId: string,
): Promise<{ success: true; lastReadAt: string } | WriteFailure> {
  const lastReadAt = new Date().toISOString();
  const { data, error } = await createAdminClient()
    .from("conversation_participants")
    .update({ last_read_at: lastReadAt })
    .eq("conversation_id", conversationId)
    .eq("user_id", userId)
    .select("user_id");
  if (error) {
    console.error("[read] conversation:", error);
    return failure("Couldn't mark that read", 500);
  }
  if (!data || data.length === 0) return failure("Conversation not found", 404);
  return { success: true, lastReadAt };
}

/** These notifications (up to 200), or every unread one. */
export async function markNotificationsRead(
  userId: string,
  which: unknown,
): Promise<{ success: true } | WriteFailure> {
  const admin = createAdminClient();
  const mark = admin.from("notifications").update({ read: true }).eq("user_id", userId).eq("read", false);
  if (which !== "all") {
    if (!Array.isArray(which) || !which.every(isUuid)) return failure("ids must be notification ids", 400);
    if (which.length === 0) return { success: true };
    if (which.length > MAX_READ_IDS) return failure(`Send up to ${MAX_READ_IDS} ids`, 400);
    mark.in("id", which);
  }
  const { error } = await mark;
  if (error) {
    console.error("[read] notifications:", error);
    return failure("Couldn't mark those read", 500);
  }
  return { success: true };
}

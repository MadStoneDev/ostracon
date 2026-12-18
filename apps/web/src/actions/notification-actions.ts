"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/utils/supabase/admin";
import { readingRateLimiter } from "@/utils/rate-limit";
import { actionWriter } from "@/lib/server/action-auth";
import { isUuid } from "@/lib/server/api-auth";
import { MAX_READ_IDS, markNotificationsRead as markRead } from "@/lib/server/read-marks";

type ActionResult = {
  success: boolean;
  error?: string;
};

async function mark(which: string[] | "all"): Promise<ActionResult> {
  const caller = await actionWriter(readingRateLimiter, { rateLimitKey: "read" });
  if ("error" in caller) return { success: false, error: caller.error };
  const result = await markRead(caller.ctx.userId, which);
  return result.success ? { success: true } : { success: false, error: result.error };
}

export async function markNotificationRead(notificationId: string): Promise<ActionResult> {
  return mark([notificationId]);
}

/** Mark several of your notifications read (a grouped row: "Nora and 11 others"). */
export async function markNotificationsRead(ids: string[]): Promise<ActionResult> {
  const clean = Array.isArray(ids) ? ids.filter(isUuid).slice(0, MAX_READ_IDS) : [];
  return clean.length ? mark(clean) : { success: true };
}

export async function markAllNotificationsRead(): Promise<ActionResult> {
  const result = await mark("all");
  if (result.success) revalidatePath("/notifications");
  return result;
}

export async function deleteNotification(notificationId: string): Promise<ActionResult> {
  if (!isUuid(notificationId)) return { success: false, error: "Notification not found" };
  const caller = await actionWriter(readingRateLimiter, { rateLimitKey: "read" });
  if ("error" in caller) return { success: false, error: caller.error };

  const { error } = await createAdminClient()
    .from("notifications")
    .delete()
    .eq("id", notificationId)
    .eq("user_id", caller.ctx.userId);
  if (error) {
    console.error("Error deleting notification:", error);
    return { success: false, error: "Failed to delete notification" };
  }
  revalidatePath("/notifications");
  return { success: true };
}

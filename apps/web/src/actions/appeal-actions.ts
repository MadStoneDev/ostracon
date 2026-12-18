"use server";

import { rpcAs } from "@/lib/server/act-as";
import { createAdminClient } from "@/utils/supabase/admin";
import { actionWriter } from "@/lib/server/action-auth";
import { writeRateLimiter } from "@/utils/rate-limit";
import { cookieWriteContext } from "@/lib/server/write-auth";
import { submitAppeal } from "@/lib/server/appeals";
import type { AppealType } from "@ostracon/shared/appeals";

type ActionResult = {
  success: boolean;
  error?: string;
};

/**
 * Send an appeal (the website's form; the app uses POST /api/appeals/:type/:id).
 * The checks and the write are in src/lib/server/appeals.ts.
 */
async function submit(type: AppealType, resolutionId: string, reason: string): Promise<ActionResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) return { success: false, error: "Too many requests. Please slow down." };
  const result = await submitAppeal(ctx, type, resolutionId, reason);
  return result.success ? { success: true } : { success: false, error: result.error };
}

export async function submitFlagAppeal(resolutionId: string, reason: string): Promise<ActionResult> {
  return submit("flag", resolutionId, reason);
}

export async function submitReportAppeal(resolutionId: string, reason: string): Promise<ActionResult> {
  return submit("report", resolutionId, reason);
}

export async function reviewAppeal(
  appealId: string,
  type: "flag" | "report",
  approved: boolean,
  notes?: string,
): Promise<ActionResult> {
  const caller = await actionWriter();
  if ("error" in caller) return { success: false, error: caller.error };
  const { supabase } = caller.ctx;
  const user = { id: caller.ctx.userId };

  // Verify reviewer is moderator or admin
  const { data: profile } = await supabase
    .from("profiles")
    .select("is_moderator, is_admin")
    .eq("id", user.id)
    .single();

  if (!profile || (!profile.is_moderator && !profile.is_admin)) {
    return { success: false, error: "Only moderators and admins can review appeals" };
  }

  const tableName = type === "flag" ? "flag_appeals" : "report_appeals";

  // Fetch the appeal to get the user_id for notification
  const { data: appeal } = await supabase
    .from(tableName)
    .select("id, user_id, status")
    .eq("id", appealId)
    .single();

  if (!appeal) {
    return { success: false, error: "Appeal not found" };
  }

  if (appeal.status !== "pending") {
    return { success: false, error: "This appeal has already been reviewed" };
  }

  const { data: updated, error } = await createAdminClient()
    .from(tableName)
    .update({
      status: approved ? "approved" : "rejected",
      reviewed_by: user.id,
      reviewed_at: new Date().toISOString(),
      reviewer_notes: notes || null,
    })
    .eq("id", appealId)
    .eq("status", "pending")
    .select("id");

  if (error) {
    console.error("Error reviewing appeal:", error);
    return { success: false, error: "Failed to review appeal" };
  }
  if (!updated?.length) return { success: false, error: "This appeal has already been reviewed" };

  // Create notification for the appealer
  await rpcAs(user.id, "create_notification", {
    p_user_id: appeal.user_id,
    p_type: approved ? "appeal_approved" : "appeal_rejected",
  });

  return { success: true };
}

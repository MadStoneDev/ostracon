"use server";

import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { requireAdminContext, logAdminAction } from "@/utils/admin";
import { revalidatePath } from "next/cache";
import { deleteFromR2 } from "@/lib/r2";
import { parseR2PublicUrl } from "@/lib/r2-url";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ActionResult = { success: boolean; error?: string };

export type ReportKind =
  | "auto"
  | "post"
  | "user"
  | "message"
  | "image"
  | "dm_blocks";

export async function resolveReport(
  kind: ReportKind,
  id: string,
  note?: string,
): Promise<ActionResult> {
  const ctx = await requireAdminContext();
  const supabase = await createClient();

  if (kind === "dm_blocks") {
    // id is the sender: marks all their unreviewed blocked DMs reviewed.
    // The log rows are kept.
    if (!UUID_RE.test(id)) return { success: false, error: "Report not found" };
    const { data, error } = await supabase.rpc("review_blocked_dms", {
      p_sender_id: id,
    });
    if (error) return { success: false, error: error.message };
    if (!data) return { success: false, error: "Report not found" };
    await logAdminAction(ctx.userId, {
      action: "report.resolve.dm_blocks",
      targetType: "user",
      targetId: id,
      reason: note,
      metadata: { blocks_reviewed: data },
    });
    revalidatePath("/admin/reports");
    revalidatePath("/admin");
    return { success: true };
  } else if (kind === "message") {
    // Kept (not deleted) so the reported message stays on record.
    const { data, error } = await supabase
      .from("message_reports")
      .update({
        status: "resolved",
        resolved_at: new Date().toISOString(),
        resolved_by: ctx.userId,
        admin_notes: note || null,
      })
      .eq("id", id)
      .select("id");
    if (error) return { success: false, error: error.message };
    if (!data || data.length === 0) {
      return { success: false, error: "Report not found" };
    }
  } else if (kind === "image") {
    // Marked reviewed (status 'approved': the image stays up). Kept, not
    // deleted, so the flag stays on record.
    const { data, error } = await supabase
      .from("images_moderation")
      .update({
        status: "approved",
        resolved_at: new Date().toISOString(),
        resolved_by: ctx.userId,
        admin_notes: note || null,
      })
      .eq("id", id)
      .select("id");
    if (error) return { success: false, error: error.message };
    if (!data || data.length === 0) {
      return { success: false, error: "Report not found" };
    }
  } else if (kind === "auto") {
    const { error } = await supabase
      .from("posts_moderation")
      .update({
        status: "resolved",
        resolved_at: new Date().toISOString(),
        resolved_by: ctx.userId,
        admin_notes: note || null,
      })
      .eq("id", id);
    if (error) return { success: false, error: error.message };
  } else if (kind === "post") {
    const { error } = await supabase.from("fragment_flags").delete().eq("id", id);
    if (error) return { success: false, error: error.message };
  } else {
    const { error } = await supabase.from("user_reports").delete().eq("id", id);
    if (error) return { success: false, error: error.message };
  }

  await logAdminAction(ctx.userId, {
    action: `report.resolve.${kind}`,
    targetType: "report",
    targetId: id,
    reason: note,
  });

  revalidatePath("/admin/reports");
  return { success: true };
}

/**
 * Remove a flagged image: delete the file from R2, then (in one database
 * transaction, remove_flagged_image in migration 004) clear every avatar,
 * cover, profile photo, community image and DM attachment using it, close
 * its pending flags as 'rejected', and write the moderation_audit_log row.
 *
 * R2 goes first: the priority is that the image stops being served. If the
 * database step then fails, retrying is safe (deleting a missing object
 * succeeds).
 */
export async function removeFlaggedImage(
  flagId: string,
  note?: string,
): Promise<ActionResult> {
  const ctx = await requireAdminContext();
  if (typeof flagId !== "string" || !UUID_RE.test(flagId)) {
    return { success: false, error: "Report not found" };
  }

  const admin = createAdminClient();
  const { data: flag, error: readError } = await admin
    .from("images_moderation")
    .select("id, image_url")
    .eq("id", flagId)
    .maybeSingle();
  if (readError) return { success: false, error: readError.message };
  if (!flag) return { success: false, error: "Report not found" };

  const target = parseR2PublicUrl(
    flag.image_url as string,
    process.env.NEXT_PUBLIC_R2_PUBLIC_URL ?? "",
  );
  if (!target) {
    return {
      success: false,
      error: "This image isn't stored in our R2 buckets, so it can't be removed here.",
    };
  }

  try {
    await deleteFromR2(target.bucket, target.key);
  } catch (error) {
    console.error("[admin] R2 delete failed:", error);
    return {
      success: false,
      error: "Couldn't delete the image from storage. Nothing was changed.",
    };
  }

  const { error } = await admin.rpc("remove_flagged_image", {
    p_actor_id: ctx.userId,
    p_flag_id: flagId,
    p_note: note?.trim() || null,
  });
  if (error) {
    console.error("[admin] remove_flagged_image failed:", error);
    return {
      success: false,
      error:
        "The image was deleted from storage, but its records weren't updated. Try again.",
    };
  }

  revalidatePath("/admin/reports");
  revalidatePath("/admin");
  return { success: true };
}

export async function deletePostAsAdmin(
  postId: string,
  reason: string,
): Promise<ActionResult> {
  const ctx = await requireAdminContext();
  const supabase = await createClient();

  const { error } = await supabase
    .from("fragments")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", postId);

  if (error) return { success: false, error: error.message };

  await logAdminAction(ctx.userId, {
    action: "post.delete",
    targetType: "post",
    targetId: postId,
    reason,
  });

  revalidatePath("/admin/reports");
  return { success: true };
}

export async function setUserRole(
  targetUserId: string,
  role: "admin" | "moderator" | "member",
): Promise<ActionResult> {
  const ctx = await requireAdminContext();
  if (!ctx.isAdmin) return { success: false, error: "Admins only" };
  if (targetUserId === ctx.userId)
    return { success: false, error: "Can't change your own role" };

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      is_admin: role === "admin",
      is_moderator: role === "moderator" || role === "admin",
    })
    .eq("id", targetUserId);

  if (error) return { success: false, error: error.message };

  await logAdminAction(ctx.userId, {
    action: `user.role.${role}`,
    targetType: "user",
    targetId: targetUserId,
  });

  revalidatePath("/admin/users");
  return { success: true };
}

export async function setAccountStatus(
  targetUserId: string,
  status: "active" | "suspended" | "banned",
  reason?: string,
): Promise<ActionResult> {
  const ctx = await requireAdminContext();

  // account_status is protected in the database (service role / site admin
  // only). Staff permission is checked above, so write with the service role
  // so moderators can still suspend and ban. set_account_status() updates the
  // profile and writes the moderation_audit_log row (actor, target, action,
  // reason) in one transaction: no status change without an audit entry.
  const { error } = await createAdminClient().rpc("set_account_status", {
    p_actor_id: ctx.userId,
    p_target_id: targetUserId,
    p_status: status,
    p_reason: reason ?? null,
    p_action: `user.${status}`,
  });

  if (error) return { success: false, error: error.message };

  revalidatePath("/admin/users");
  return { success: true };
}

/**
 * Resolve a community-scoped report. Unlike resolveReport, this is scoped
 * to a community mod's authority — they can only act on reports whose
 * community_id matches a community they moderate.
 */
export async function resolveCommunityReport(
  kind: "auto" | "post",
  reportId: string,
  note?: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Not authenticated" };

  // Look up the report's community
  const table = kind === "auto" ? "posts_moderation" : "fragment_flags";
  const { data: row } = await supabase
    .from(table)
    .select("community_id")
    .eq("id", reportId)
    .single();

  if (!row?.community_id) {
    return { success: false, error: "Report not scoped to a community" };
  }

  // Verify caller is a mod of that community
  const { data: membership } = await supabase
    .from("community_members")
    .select("role")
    .eq("community_id", row.community_id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!membership || !["admin", "moderator"].includes(membership.role)) {
    return { success: false, error: "Not a community mod" };
  }

  if (kind === "auto") {
    const { error } = await supabase
      .from("posts_moderation")
      .update({
        status: "resolved",
        resolved_at: new Date().toISOString(),
        resolved_by: user.id,
        admin_notes: note || null,
      })
      .eq("id", reportId);
    if (error) return { success: false, error: error.message };
  } else {
    const { error } = await supabase.from("fragment_flags").delete().eq("id", reportId);
    if (error) return { success: false, error: error.message };
  }

  await logAdminAction(user.id, {
    action: `community_report.resolve.${kind}`,
    targetType: "report",
    targetId: reportId,
    reason: note,
    metadata: { community_id: row.community_id },
  });

  revalidatePath(`/connect`);
  return { success: true };
}

export async function reviewAppealAsAdmin(
  appealId: string,
  type: "flag" | "report",
  approved: boolean,
  notes?: string,
): Promise<ActionResult> {
  const ctx = await requireAdminContext();
  // Delegate to the existing appeal action, then audit
  const { reviewAppeal } = await import("@/actions/appeal-actions");
  const result = await reviewAppeal(appealId, type, approved, notes);
  if (!result.success) return result;

  await logAdminAction(ctx.userId, {
    action: `appeal.${approved ? "approve" : "reject"}.${type}`,
    targetType: "appeal",
    targetId: appealId,
    reason: notes,
  });

  revalidatePath("/admin/appeals");
  return { success: true };
}

/**
 * Issue a sticky age-verification warning. Creates one row per user (at most
 * one unresolved at a time) and a notification. Resolving with 'suspended'
 * also sets the profile to account_status='suspended'.
 */
export async function issueAgeWarning(
  targetUserId: string,
  reason: string,
  reportId?: string,
): Promise<ActionResult> {
  const ctx = await requireAdminContext();
  const supabase = await createClient();

  // Refuse if one is already open
  const { data: existing } = await supabase
    .from("age_verification_warnings")
    .select("id")
    .eq("user_id", targetUserId)
    .is("resolved_at", null)
    .maybeSingle();

  if (existing) {
    return { success: false, error: "User already has an open age warning" };
  }

  const { error } = await supabase.from("age_verification_warnings").insert({
    user_id: targetUserId,
    issued_by: ctx.userId,
    report_id: reportId ?? null,
    reason,
  });

  if (error) return { success: false, error: error.message };

  // Drop a notification so the user sees it immediately
  await supabase.rpc("create_notification", {
    p_user_id: targetUserId,
    p_type: "age_warning",
  });

  await logAdminAction(ctx.userId, {
    action: "user.age_warning.issue",
    targetType: "user",
    targetId: targetUserId,
    reason,
    metadata: { report_id: reportId },
  });

  revalidatePath("/admin/users");
  return { success: true };
}

export async function resolveAgeWarning(
  warningId: string,
  resolution: "verified" | "suspended" | "dismissed",
  notes?: string,
): Promise<ActionResult> {
  const ctx = await requireAdminContext();
  const supabase = await createClient();

  const { data: warning } = await supabase
    .from("age_verification_warnings")
    .select("user_id, resolved_at")
    .eq("id", warningId)
    .single();

  if (!warning) return { success: false, error: "Warning not found" };
  if (warning.resolved_at) return { success: false, error: "Already resolved" };

  const { error } = await supabase
    .from("age_verification_warnings")
    .update({
      resolved_at: new Date().toISOString(),
      resolution,
    })
    .eq("id", warningId);

  if (error) return { success: false, error: error.message };

  // If the resolution is "suspended", also suspend the account (service role:
  // account_status is protected in the database, staff checked above). The RPC
  // writes the audit row in the same transaction.
  if (resolution === "suspended") {
    const { error: suspendError } = await createAdminClient().rpc(
      "set_account_status",
      {
        p_actor_id: ctx.userId,
        p_target_id: warning.user_id,
        p_status: "suspended",
        p_reason: notes ?? null,
        p_action: "user.suspended",
        p_metadata: { age_warning_id: warningId },
      },
    );
    if (suspendError) return { success: false, error: suspendError.message };
  }

  await logAdminAction(ctx.userId, {
    action: `user.age_warning.${resolution}`,
    targetType: "user",
    targetId: warning.user_id,
    reason: notes,
  });

  revalidatePath("/admin/users");
  return { success: true };
}

export async function deleteCommunityAsAdmin(
  communityId: string,
  reason: string,
): Promise<ActionResult> {
  const ctx = await requireAdminContext();
  if (!ctx.isAdmin) return { success: false, error: "Admins only" };

  const supabase = await createClient();
  const { error } = await supabase.from("communities").delete().eq("id", communityId);
  if (error) return { success: false, error: error.message };

  await logAdminAction(ctx.userId, {
    action: "community.delete",
    targetType: "community",
    targetId: communityId,
    reason,
  });

  revalidatePath("/admin/communities");
  return { success: true };
}

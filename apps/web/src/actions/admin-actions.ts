"use server";

import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { requireAdminContext, logAdminAction, type AdminContext } from "@/utils/admin";
import { revalidatePath } from "next/cache";
import { deleteFromR2 } from "@/lib/r2";
import { parseR2PublicUrl } from "@/lib/r2-url";
import { isQueueKind, isSuspensionHours, type QueueKind } from "@/lib/admin/queue-policy";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";
import { anonymousAuthors, anonymousCommentAuthors } from "@/lib/server/post-owner";
import { communityRuleTitles, siteRuleTitle } from "@/lib/site-rules";

/**
 * Staff actions. Every write here uses the service role (users, staff
 * included, can't write moderation tables or other people's content since
 * migration 006) after requireAdminContext() has checked the caller, and
 * every action writes moderation_audit_log.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ActionResult = { success: boolean; error?: string };

export type ReportKind = QueueKind;

/** The queue item an action was taken from (resolved along with it). */
export type QueueRef = { kind: QueueKind; id: string };

function revalidateAdmin() {
  revalidatePath("/admin");
  revalidatePath("/admin/reports");
}

/**
 * Close one queue item. Reports are kept (status 'resolved'; images
 * 'approved', meaning the image stays up), so history and time-to-resolve
 * survive. Repeat blocked-DM senders: every unreviewed block is marked
 * reviewed. Returns an error message, or null.
 */
async function closeItem(
  ctx: AdminContext,
  ref: QueueRef,
  note: string | null,
): Promise<string | null> {
  if (!isQueueKind(ref.kind) || typeof ref.id !== "string" || !UUID_RE.test(ref.id)) {
    return "Report not found";
  }

  if (ref.kind === "dm_blocks") {
    // review_blocked_dms (migration 004) checks the caller is staff and
    // records them as the reviewer, so it runs as the caller.
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("review_blocked_dms", { p_sender_id: ref.id });
    if (error) return error.message;
    if (!data) return "Already reviewed";
    return null;
  }

  const now = new Date().toISOString();
  const table = {
    auto: "posts_moderation",
    post: "fragment_flags",
    user: "user_reports",
    profile: "profiles_moderation",
    message: "message_reports",
    image: "images_moderation",
    community: "community_reports",
  }[ref.kind];
  const { data, error } = await createAdminClient()
    .from(table)
    .update({
      status: ref.kind === "image" ? "approved" : "resolved",
      resolved_at: now,
      resolved_by: ctx.userId,
      admin_notes: note,
    })
    .eq("id", ref.id)
    .eq("status", "pending")
    .select("id");
  if (error) return error.message;
  if (!data || data.length === 0) return "Already resolved, or not found";
  return null;
}

export async function resolveReport(
  kind: ReportKind,
  id: string,
  note?: string,
): Promise<ActionResult> {
  const ctx = await requireAdminContext();
  const trimmed = note?.trim().slice(0, 1000) || null;
  const error = await closeItem(ctx, { kind, id }, trimmed);
  if (error) return { success: false, error };

  await logAdminAction(ctx.userId, {
    action: `report.resolve.${kind}`,
    targetType: kind === "dm_blocks" ? "user" : "report",
    targetId: id,
    reason: trimmed,
  });

  revalidateAdmin();
  return { success: true };
}

/** Resolve the item an action came from; failures are reported, not fatal. */
async function closeFromAction(ctx: AdminContext, item: QueueRef | undefined, note: string | null) {
  if (!item) return;
  const error = await closeItem(ctx, item, note);
  if (error && !error.startsWith("Already")) {
    console.error("[admin] closing item after action failed:", error);
  }
}

/** A short notification for the user ("A moderator took action..."). */
async function notifyModerationAction(userId: string | null | undefined) {
  if (!userId) return;
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_notification", {
    p_user_id: userId,
    p_type: "moderation_action",
  });
  if (error) console.error("[admin] moderation notification failed:", error);
}

/**
 * Moderators may act on members only; admins may act on anyone but
 * themselves. Returns an error message, or null.
 */
async function checkTarget(ctx: AdminContext, userId: string): Promise<string | null> {
  if (typeof userId !== "string" || !UUID_RE.test(userId)) return "User not found";
  if (userId === ctx.userId) return "You can't do that to your own account";
  if (isAnonymousAuthor(userId)) return "That's the Anonymous placeholder, not a person";
  const { data: target } = await createAdminClient()
    .from("profiles")
    .select("is_admin, is_moderator")
    .eq("id", userId)
    .maybeSingle();
  if (!target) return "User not found";
  if ((target.is_admin || target.is_moderator) && !ctx.isAdmin) {
    return "Only admins can act on staff accounts";
  }
  return null;
}

/**
 * Remove a post, comment or message (soft delete: kept for the record,
 * hidden everywhere). Every open report on the same content is resolved, and
 * the author is notified.
 */
export async function removeContent(
  target: { type: "post" | "comment" | "message"; id: string },
  options: { reason?: string; item?: QueueRef } = {},
): Promise<ActionResult> {
  const ctx = await requireAdminContext();
  if (!target || typeof target.id !== "string" || !UUID_RE.test(target.id)) {
    return { success: false, error: "Not found" };
  }
  const reason = options.reason?.trim().slice(0, 1000) || null;
  const admin = createAdminClient();
  const now = new Date().toISOString();
  const resolved = { status: "resolved", resolved_at: now, resolved_by: ctx.userId, admin_notes: reason };

  let authorId: string | null = null;
  let closed = 0;

  if (target.type === "post") {
    const { data, error } = await admin
      .from("fragments")
      .update({ deleted_at: now })
      .eq("id", target.id)
      .select("user_id");
    if (error) return { success: false, error: error.message };
    if (!data?.length) return { success: false, error: "Post not found" };
    authorId = data[0].user_id;
    // Anonymous post: tell the real author.
    if (isAnonymousAuthor(authorId)) {
      authorId = (await anonymousAuthors([target.id])).get(target.id) ?? null;
    }
    const [a, b] = await Promise.all([
      admin.from("posts_moderation").update(resolved).eq("post_id", target.id).is("comment_id", null).eq("status", "pending").select("id"),
      admin.from("fragment_flags").update(resolved).eq("fragment_id", target.id).eq("status", "pending").select("id"),
    ]);
    closed = (a.data?.length ?? 0) + (b.data?.length ?? 0);
  } else if (target.type === "comment") {
    const { data, error } = await admin
      .from("fragment_comments")
      .update({ deleted_at: now })
      .eq("id", target.id)
      .select("user_id, fragment_id");
    if (error) return { success: false, error: error.message };
    if (!data?.length) return { success: false, error: "Comment not found" };
    authorId = data[0].user_id;
    // "Anonymous · author" comment: tell the real author.
    if (isAnonymousAuthor(authorId)) {
      authorId = (await anonymousCommentAuthors([target.id])).get(target.id) ?? null;
    }
    const { data: c } = await admin
      .from("posts_moderation")
      .update(resolved)
      .eq("comment_id", target.id)
      .eq("status", "pending")
      .select("id");
    closed = c?.length ?? 0;
    revalidatePath(`/post/${data[0].fragment_id}`);
  } else if (target.type === "message") {
    const { data, error } = await admin
      .from("messages")
      .update({ is_deleted: true })
      .eq("id", target.id)
      .select("sender_id");
    if (error) return { success: false, error: error.message };
    if (!data?.length) return { success: false, error: "Message not found" };
    authorId = data[0].sender_id;
    const { data: m } = await admin
      .from("message_reports")
      .update(resolved)
      .eq("message_id", target.id)
      .eq("status", "pending")
      .select("id");
    closed = m?.length ?? 0;
  } else {
    return { success: false, error: "Not found" };
  }

  await closeFromAction(ctx, options.item, reason);
  await notifyModerationAction(authorId);
  await logAdminAction(ctx.userId, {
    action: `${target.type}.remove`,
    targetType: target.type,
    targetId: target.id,
    reason,
    metadata: { author_id: authorId, reports_resolved: closed, item: options.item ?? null },
  });

  revalidateAdmin();
  return { success: true };
}

/** The rule a warning is for: a site rule (by id) or one of a community's. */
export type WarningRule =
  | { source: "site"; ruleId: string }
  | { source: "community"; communityId: string; rule: string };

/**
 * Warn a user: a user_warnings row with the rule they broke and an optional
 * note (both shown to them), a notification and an audit entry.
 */
export async function warnUser(
  userId: string,
  rule: WarningRule,
  note?: string,
  item?: QueueRef,
): Promise<ActionResult> {
  const ctx = await requireAdminContext();
  const blocked = await checkTarget(ctx, userId);
  if (blocked) return { success: false, error: blocked };

  let ruleText: string | null = null;
  let communityId: string | null = null;
  if (rule?.source === "site") {
    ruleText = siteRuleTitle(rule.ruleId);
  } else if (rule?.source === "community" && UUID_RE.test(rule.communityId ?? "")) {
    const { data: community } = await createAdminClient()
      .from("communities")
      .select("id, rules")
      .eq("id", rule.communityId)
      .maybeSingle();
    const wanted = (rule.rule ?? "").trim();
    if (community && communityRuleTitles(community.rules).includes(wanted)) {
      ruleText = wanted;
      communityId = community.id as string;
    }
  }
  if (!ruleText) return { success: false, error: "Pick the rule that was broken" };
  const noteText = (note ?? "").trim().slice(0, 1000) || null;

  const { error } = await createAdminClient().from("user_warnings").insert({
    user_id: userId,
    issued_by: ctx.userId,
    reason: ruleText,
    rule: ruleText,
    rule_source: rule.source,
    community_id: communityId,
    note: noteText,
    source_kind: item?.kind ?? null,
    source_id: item?.id ?? null,
  });
  if (error) return { success: false, error: error.message };

  const summary = `${ruleText}${noteText ? ` (${noteText})` : ""}`;
  await closeFromAction(ctx, item, `Warned: ${summary}`);
  await notifyModerationAction(userId);
  await logAdminAction(ctx.userId, {
    action: "user.warn",
    targetType: "user",
    targetId: userId,
    reason: summary,
    metadata: { item: item ?? null, rule: ruleText, rule_source: rule.source, community_id: communityId },
  });

  revalidateAdmin();
  revalidatePath(`/admin/users/${userId}`);
  return { success: true };
}

/**
 * Suspend for a set time (hours from SUSPENSION_OPTIONS) or until lifted
 * (null). /api/cron/lift-suspensions ends timed ones.
 */
export async function suspendUser(
  userId: string,
  hours: number | null,
  reason: string,
  item?: QueueRef,
  /** A site rule id (SITE_RULES): shown to the user with the note. */
  ruleId?: string,
): Promise<ActionResult> {
  const ctx = await requireAdminContext();
  const blocked = await checkTarget(ctx, userId);
  if (blocked) return { success: false, error: blocked };
  if (!isSuspensionHours(hours)) return { success: false, error: "Choose how long" };
  const text = (reason ?? "").trim().slice(0, 1000) || null;
  const until = hours === null ? null : new Date(Date.now() + hours * 3600_000).toISOString();
  const rule = ruleId ? siteRuleTitle(ruleId) : null;
  if (ruleId && !rule) return { success: false, error: "Unknown rule" };

  // set_account_status() updates the profile and writes the audit row in one
  // transaction (service role only).
  const { error } = await createAdminClient().rpc("set_account_status", {
    p_actor_id: ctx.userId,
    p_target_id: userId,
    p_status: "suspended",
    p_reason: text,
    p_action: "user.suspended",
    // The suspended page shows the rule and the reason (the moderator's note).
    p_metadata: { hours, item: item ?? null, rule },
    p_until: until,
  });
  if (error) return { success: false, error: error.message };

  await closeFromAction(ctx, item, `Suspended${hours ? ` for ${hours}h` : ""}${text ? `: ${text}` : ""}`);
  revalidateAdmin();
  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${userId}`);
  return { success: true };
}

export async function banUser(
  userId: string,
  reason: string,
  item?: QueueRef,
): Promise<ActionResult> {
  const ctx = await requireAdminContext();
  const blocked = await checkTarget(ctx, userId);
  if (blocked) return { success: false, error: blocked };
  const text = (reason ?? "").trim().slice(0, 1000) || null;

  const { error } = await createAdminClient().rpc("set_account_status", {
    p_actor_id: ctx.userId,
    p_target_id: userId,
    p_status: "banned",
    p_reason: text,
    p_action: "user.banned",
    p_metadata: { item: item ?? null },
  });
  if (error) return { success: false, error: error.message };

  await closeFromAction(ctx, item, `Banned${text ? `: ${text}` : ""}`);
  revalidateAdmin();
  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${userId}`);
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
  return removeContent({ type: "post", id: postId }, { reason });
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
  const blocked = await checkTarget(ctx, targetUserId);
  if (blocked) return { success: false, error: blocked };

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
  revalidatePath(`/admin/users/${targetUserId}`);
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

  // Checked above; written with the service role (users can't write report
  // tables since migration 006). Kept with a status rather than deleted.
  const { error } = await createAdminClient()
    .from(table)
    .update({
      status: "resolved",
      resolved_at: new Date().toISOString(),
      resolved_by: user.id,
      admin_notes: note || null,
    })
    .eq("id", reportId)
    .eq("community_id", row.community_id);
  if (error) return { success: false, error: error.message };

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

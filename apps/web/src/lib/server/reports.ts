import { after } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { writeRateLimiter } from "@/utils/rate-limit";
import {
  MAX_FLAG_DETAILS_LENGTH,
  countWords,
  isPostFlagReason,
  isTopPriorityFlagReason,
  minDetailWords,
  postFlagReasonLabel,
} from "@ostracon/shared/reports";
import { pushStaffPriorityReport } from "@/lib/push/events";
import { failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";
import {
  isProfilePhotoReportReason,
  profilePhotoReportLabel,
  profilePhotoReportRisk,
} from "@ostracon/shared/profile-photos";

/**
 * User reports. Users can't write to report tables (migration 006), so every
 * report is checked here and written with the service role. Shared by the
 * server actions (src/actions/report-actions.ts) and POST /api/reports.
 * Server only.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MAX_REPORT_REASON_LENGTH = 300;

type ReportResult = { success: true } | WriteFailure;

async function limited(userId: string): Promise<WriteFailure | null> {
  const { success } = await writeRateLimiter.limit(userId);
  return success ? null : failure("Too many requests. Please slow down.", 429);
}

/** Reason and details for a post or comment report. */
function checkFlag(reason: string, details: string | null | undefined):
  | { ok: true; details: string }
  | { ok: false; failure: WriteFailure } {
  // Reasons are a fixed list (packages/shared/src/reports.ts). "worried" and "self_harm"
  // go to the top of the admin queue and don't need a written explanation.
  if (!isPostFlagReason(reason)) return { ok: false, failure: failure("Choose a reason", 400) };
  const trimmed = (details ?? "").trim();
  if (trimmed.length > MAX_FLAG_DETAILS_LENGTH) {
    return {
      ok: false,
      failure: failure(`Details must be ${MAX_FLAG_DETAILS_LENGTH} characters or less`, 400),
    };
  }
  if (countWords(trimmed) < minDetailWords(reason)) {
    return {
      ok: false,
      failure: failure(`Please add at least ${minDetailWords(reason)} words of detail`, 400),
    };
  }
  return { ok: true, details: trimmed };
}

export async function reportPost(
  ctx: WriteContext,
  postId: string,
  reason: string,
  details?: string | null,
): Promise<ReportResult> {
  const slow = await limited(ctx.userId);
  if (slow) return slow;
  if (typeof postId !== "string" || !UUID_RE.test(postId)) return failure("Post not found", 404);
  const checked = checkFlag(reason, details);
  if (!checked.ok) return checked.failure;

  // Only posts the reporter can see (read as the user).
  const { data: post } = await ctx.supabase.from("fragments").select("id").eq("id", postId).maybeSingle();
  if (!post) return failure("Post not found", 404);

  const { error } = await createAdminClient().from("fragment_flags").insert({
    reporter_id: ctx.userId,
    fragment_id: postId,
    reason,
    details: checked.details || null,
  });
  if (error) {
    if (error.code === "23505") return failure("You have already flagged this post", 409);
    console.error("Error flagging fragment:", error);
    return failure("Failed to flag post", 500);
  }

  if (isTopPriorityFlagReason(reason)) {
    after(() =>
      pushStaffPriorityReport({
        title:
          reason === "worried" ? "Someone is worried about a user" : "Post reported as self-harm",
        body: "Top priority. Open /admin/reports.",
        // One alert per post and reason, however many people report it.
        dedupeKey: `flag:${reason}:${postId}`,
      }),
    );
  }
  return { success: true };
}

/**
 * Report a comment. Stored in posts_moderation with comment_id and the
 * reporter (comments have no flag table of their own).
 */
export async function reportComment(
  ctx: WriteContext,
  commentId: string,
  reason: string,
  details?: string | null,
): Promise<ReportResult> {
  const slow = await limited(ctx.userId);
  if (slow) return slow;
  if (typeof commentId !== "string" || !UUID_RE.test(commentId)) {
    return failure("Comment not found", 404);
  }
  const checked = checkFlag(reason, details);
  if (!checked.ok) return checked.failure;

  const { data: comment } = await ctx.supabase
    .from("fragment_comments")
    .select("id, fragment_id, user_id")
    .eq("id", commentId)
    .maybeSingle();
  if (!comment) return failure("Comment not found", 404);
  if (comment.user_id === ctx.userId) return failure("You can't report your own comment", 400);
  if (isAnonymousAuthor(comment.user_id)) {
    // Their own comment on their anonymous post (comment_authors: own rows only).
    const { data: mine } = await ctx.supabase
      .from("comment_authors")
      .select("comment_id")
      .eq("comment_id", commentId)
      .maybeSingle();
    if (mine) return failure("You can't report your own comment", 400);
  }

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("posts_moderation")
    .select("id")
    .eq("comment_id", commentId)
    .eq("reported_by", ctx.userId)
    .eq("status", "pending")
    .limit(1);
  if (existing && existing.length > 0) return failure("You have already reported this comment", 409);

  const top = isTopPriorityFlagReason(reason);
  const label = postFlagReasonLabel(reason);
  const { error } = await admin.from("posts_moderation").insert({
    post_id: comment.fragment_id,
    comment_id: commentId,
    reported_by: ctx.userId,
    reason: top ? reason : checked.details ? `${label}: ${checked.details}` : label,
    admin_notes: top && checked.details ? `Reporter: ${checked.details}` : null,
    risk_level: top ? "critical" : "medium",
    status: "pending",
  });
  if (error) {
    console.error("Error reporting comment:", error);
    return failure("Failed to report comment", 500);
  }

  if (top) {
    after(() =>
      pushStaffPriorityReport({
        title:
          reason === "worried" ? "Someone is worried about a user" : "Comment reported as self-harm",
        body: "Top priority. Open /admin/reports.",
        dedupeKey: `commentflag:${reason}:${commentId}`,
      }),
    );
  }
  return { success: true };
}

export async function reportUserAccount(
  ctx: WriteContext,
  reportedUserId: string,
  reason: string,
  details?: string | null,
): Promise<ReportResult> {
  if (ctx.userId === reportedUserId) return failure("You cannot report yourself", 400);
  if (isAnonymousAuthor(reportedUserId)) {
    return failure("Anonymous posts can't be reported as a user; report the post instead", 400);
  }
  const slow = await limited(ctx.userId);
  if (slow) return slow;
  if (typeof reportedUserId !== "string" || !UUID_RE.test(reportedUserId)) {
    return failure("User not found", 404);
  }
  const trimmedReason = (reason ?? "").trim();
  if (!trimmedReason) return failure("A reason is required", 400);
  if (trimmedReason.length > MAX_REPORT_REASON_LENGTH) return failure("That reason is too long", 400);
  const trimmedDetails = (details ?? "").trim();
  if (trimmedDetails.length > MAX_FLAG_DETAILS_LENGTH) {
    return failure(`Details must be ${MAX_FLAG_DETAILS_LENGTH} characters or less`, 400);
  }

  const admin = createAdminClient();
  const { data: target } = await admin.from("profiles").select("id").eq("id", reportedUserId).maybeSingle();
  if (!target) return failure("User not found", 404);

  const { error } = await admin.from("user_reports").insert({
    reporter_id: ctx.userId,
    reported_user_id: reportedUserId,
    reason: trimmedReason,
    details: trimmedDetails || null,
  });
  if (error) {
    if (error.code === "23505") return failure("You have already reported this user", 409);
    console.error("Error reporting user:", error);
    return failure("Failed to report user", 500);
  }
  return { success: true };
}

/**
 * Report a community ("Report this community" on its About tab): stored in
 * community_reports (migration 011), one open report per person.
 */
export async function reportCommunity(
  ctx: WriteContext,
  communityId: string,
  reason: string,
  details?: string | null,
): Promise<ReportResult> {
  const slow = await limited(ctx.userId);
  if (slow) return slow;
  if (typeof communityId !== "string" || !UUID_RE.test(communityId)) {
    return failure("Community not found", 404);
  }
  const trimmedReason = (reason ?? "").trim();
  if (!trimmedReason) return failure("A reason is required", 400);
  if (trimmedReason.length > MAX_REPORT_REASON_LENGTH) return failure("That reason is too long", 400);
  const trimmedDetails = (details ?? "").trim();
  if (trimmedDetails.length > MAX_FLAG_DETAILS_LENGTH) {
    return failure(`Details must be ${MAX_FLAG_DETAILS_LENGTH} characters or less`, 400);
  }

  // As the user: they must be able to see it.
  const { data: community } = await ctx.supabase
    .from("communities")
    .select("id")
    .eq("id", communityId)
    .maybeSingle();
  if (!community) return failure("Community not found", 404);

  const { error } = await createAdminClient().from("community_reports").insert({
    community_id: communityId,
    reporter_id: ctx.userId,
    reason: trimmedReason,
    details: trimmedDetails || null,
  });
  if (error) {
    if (error.code === "23505") return failure("You've already reported this community", 409);
    console.error("Error reporting community:", error);
    return failure("Failed to report community", 500);
  }
  return { success: true };
}

/**
 * Report an image (a profile photo). The uploader is looked up from
 * profile_photos when the URL is one of them.
 */
export async function reportImage(
  ctx: WriteContext,
  imageUrl: string,
  reason: string,
): Promise<ReportResult> {
  const slow = await limited(ctx.userId);
  if (slow) return slow;
  const url = typeof imageUrl === "string" ? imageUrl.trim() : "";
  if (!/^https:\/\//i.test(url) || url.length > 2000) return failure("Image not found", 404);
  const trimmedReason = (reason ?? "").trim();
  if (!trimmedReason) return failure("A reason is required", 400);
  if (trimmedReason.length > MAX_REPORT_REASON_LENGTH) return failure("That reason is too long", 400);

  const admin = createAdminClient();
  const [{ data: photo }, { data: existing }] = await Promise.all([
    admin.from("profile_photos").select("user_id").eq("photo_url", url).limit(1).maybeSingle(),
    admin
      .from("images_moderation")
      .select("id")
      .eq("image_url", url)
      .eq("reported_by", ctx.userId)
      .eq("status", "pending")
      .limit(1),
  ]);
  if (existing && existing.length > 0) return failure("You have already reported this image", 409);

  const { error } = await admin.from("images_moderation").insert({
    image_url: url,
    uploaded_by: (photo as { user_id?: string } | null)?.user_id ?? null,
    reported_by: ctx.userId,
    reason: trimmedReason,
    risk_level: "medium",
  });
  if (error) {
    console.error("Error reporting image:", error);
    return failure("Failed to report image", 500);
  }
  return { success: true };
}

/**
 * Report a profile photo (F.25): anyone who can see it. It goes into the
 * admin queue (images_moderation, as "Profile photo: <reason>"), where a
 * moderator can remove it (remove_flagged_image). One open report per
 * person and photo; a child in the photo goes to the top.
 */
export async function reportProfilePhoto(
  ctx: WriteContext,
  photoId: string,
  reason: string,
  details?: string | null,
): Promise<ReportResult> {
  const slow = await limited(ctx.userId);
  if (slow) return slow;
  if (typeof photoId !== "string" || !UUID_RE.test(photoId)) return failure("Photo not found", 404);
  if (!isProfilePhotoReportReason(reason)) return failure("Choose a reason", 400);
  const trimmed = (details ?? "").trim();
  if (trimmed.length > MAX_FLAG_DETAILS_LENGTH) {
    return failure(`Details must be ${MAX_FLAG_DETAILS_LENGTH} characters or less`, 400);
  }

  // As the user: only a photo they can see (blocks and visibility apply).
  const { data: photo } = await ctx.supabase
    .from("profile_photos")
    .select("id, user_id, photo_url")
    .eq("id", photoId)
    .maybeSingle();
  if (!photo) return failure("Photo not found", 404);
  const row = photo as { user_id: string; photo_url: string };
  if (row.user_id === ctx.userId) return failure("You can't report your own photo", 400);

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("images_moderation")
    .select("id")
    .eq("image_url", row.photo_url)
    .eq("reported_by", ctx.userId)
    .eq("status", "pending")
    .limit(1);
  if (existing && existing.length > 0) return failure("You have already reported this photo", 409);

  const label = profilePhotoReportLabel(reason);
  const risk = profilePhotoReportRisk(reason);
  const { error } = await admin.from("images_moderation").insert({
    image_url: row.photo_url,
    uploaded_by: row.user_id,
    reported_by: ctx.userId,
    reason: `Profile photo: ${label}${trimmed ? ` (${trimmed})` : ""}`.slice(0, 2300),
    risk_level: risk,
    status: "pending",
  });
  if (error) {
    console.error("Error reporting profile photo:", error);
    return failure("Failed to report photo", 500);
  }
  if (risk === "critical") {
    after(() =>
      pushStaffPriorityReport({
        title: "Profile photo reported: a child is in it",
        body: "Top priority. Open /admin/reports.",
        dedupeKey: `photo:${reason}:${photoId}`,
      }),
    );
  }
  return { success: true };
}

/**
 * The quick report button's post reports: free-text reasons, stored as a
 * user report in posts_moderation (medium risk).
 */
export async function reportPostQuick(
  ctx: WriteContext,
  postId: string,
  reason: string,
): Promise<ReportResult> {
  const slow = await limited(ctx.userId);
  if (slow) return slow;
  if (typeof postId !== "string" || !UUID_RE.test(postId)) return failure("Post not found", 404);
  const trimmedReason = (reason ?? "").trim();
  if (!trimmedReason) return failure("A reason is required", 400);
  if (trimmedReason.length > MAX_REPORT_REASON_LENGTH) return failure("That reason is too long", 400);

  const { data: post } = await ctx.supabase.from("fragments").select("id").eq("id", postId).maybeSingle();
  if (!post) return failure("Post not found", 404);

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("posts_moderation")
    .select("id")
    .eq("post_id", postId)
    .is("comment_id", null)
    .eq("reported_by", ctx.userId)
    .eq("status", "pending")
    .limit(1);
  if (existing && existing.length > 0) return failure("You have already reported this post", 409);

  const { error } = await admin.from("posts_moderation").insert({
    post_id: postId,
    reported_by: ctx.userId,
    reason: trimmedReason,
    risk_level: "medium",
    status: "pending",
  });
  if (error) {
    console.error("Error reporting post:", error);
    return failure("Failed to report post", 500);
  }
  return { success: true };
}

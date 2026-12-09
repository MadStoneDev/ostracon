import { createAdminClient } from "@/utils/supabase/admin";
import { createDmClassifier } from "@/lib/messages/dm-safety";
import { DM_SAFETY_TERMS } from "@ostracon/shared/dm-safety-terms";
import { hasSelfHarmLanguage } from "@/lib/content-safety";
import { pushStaffPriorityReport } from "@/lib/push/events";

/**
 * Self-harm language in posts and comments (the DM term list). The post or
 * comment still publishes; the author is shown crisis resources (the action
 * returns showCrisisResources) and staff get a 'critical' posts_moderation
 * row, which /admin/reports puts at the top, plus a push. Server only.
 */

const classify = createDmClassifier(DM_SAFETY_TERMS);

export function containsSelfHarm(...texts: (string | null | undefined)[]): boolean {
  return hasSelfHarmLanguage(classify, ...texts);
}

/**
 * Queue a top-priority flag for a post (or one of its comments) unless one is
 * already pending. Uses the service role: users can't set risk levels.
 */
export async function flagSelfHarm(target: {
  postId: string;
  commentId?: string | null;
}): Promise<void> {
  try {
    const admin = createAdminClient();
    let existing = admin
      .from("posts_moderation")
      .select("id")
      .eq("post_id", target.postId)
      .eq("reason", "self_harm")
      .eq("status", "pending")
      .limit(1);
    existing = target.commentId
      ? existing.eq("comment_id", target.commentId)
      : existing.is("comment_id", null);
    const { data: pending } = await existing;
    if (pending && pending.length > 0) return;

    const { error } = await admin.from("posts_moderation").insert({
      post_id: target.postId,
      comment_id: target.commentId ?? null,
      reported_by: null,
      reason: "self_harm",
      risk_level: "critical",
      status: "pending",
    });
    if (error) {
      console.error("[crisis] self-harm flag failed:", error);
      return;
    }

    await pushStaffPriorityReport({
      title: target.commentId
        ? "Self-harm language in a comment"
        : "Self-harm language in a post",
      body: "Top priority. Open /admin/reports.",
      dedupeKey: target.commentId
        ? `selfharm:comment:${target.commentId}`
        : `selfharm:post:${target.postId}`,
    });
  } catch (error) {
    console.error("[crisis] self-harm flag failed:", error);
  }
}

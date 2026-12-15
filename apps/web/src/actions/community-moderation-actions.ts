"use server";

import { revalidatePath } from "next/cache";
import { cookieWriteContext } from "@/lib/server/write-auth";
import { communityRateLimiter } from "@/utils/rate-limit";
import {
  removeCommunityComment,
  removeCommunityPost,
  resolveCommunityReport,
} from "@/lib/server/community-moderation";
import { isCommunityReportKind } from "@ostracon/shared/community-admin";

/**
 * A community's moderators on the website (F.28): resolve a report, remove
 * a post or a comment. The checks and writes are in
 * src/lib/server/community-moderation.ts, shared with the app's routes
 * (/api/communities/:name/…).
 */

type ActionResult = { success: boolean; error?: string };

async function run(
  name: string,
  fn: (ctx: NonNullable<Awaited<ReturnType<typeof cookieWriteContext>>>) => Promise<{ success: true } | { success: false; error: string }>,
): Promise<ActionResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const { success: allowed } = await communityRateLimiter.limit(`${ctx.userId}:mod`);
  if (!allowed) return { success: false, error: "Too many requests. Please slow down." };
  const result = await fn(ctx);
  if (!result.success) return { success: false, error: result.error };
  revalidatePath(`/connect/${name}`);
  revalidatePath(`/connect/${name}/moderation`);
  return { success: true };
}

export async function resolveCommunityReportAction(name: string, kind: string, reportId: string, note?: string): Promise<ActionResult> {
  if (!isCommunityReportKind(kind)) return { success: false, error: "Report not found" };
  return run(name, (ctx) => resolveCommunityReport(ctx, name, kind, reportId, note));
}

export async function removeCommunityPostAction(name: string, postId: string, reason?: string): Promise<ActionResult> {
  return run(name, (ctx) => removeCommunityPost(ctx, name, postId, reason));
}

export async function removeCommunityCommentAction(name: string, commentId: string, reason?: string): Promise<ActionResult> {
  return run(name, (ctx) => removeCommunityComment(ctx, name, commentId, reason));
}

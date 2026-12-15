"use server";

import { cookieWriteContext } from "@/lib/server/write-auth";
import {
  reportComment,
  reportCommunity as reportCommunityAs,
  reportImage,
  reportPost,
  reportUserAccount,
} from "@/lib/server/reports";

/**
 * Reports. The checks and the service-role writes are in
 * src/lib/server/reports.ts (shared with POST /api/reports); users can't
 * write to report tables directly (migration 006).
 */

type ActionResult = {
  success: boolean;
  error?: string;
};

async function run(
  fn: (ctx: NonNullable<Awaited<ReturnType<typeof cookieWriteContext>>>) => Promise<
    { success: true } | { success: false; error: string }
  >,
): Promise<ActionResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };
  const result = await fn(ctx);
  return result.success ? { success: true } : { success: false, error: result.error };
}

export async function flagFragment(
  fragmentId: string,
  reason: string,
  details: string,
): Promise<ActionResult> {
  return run((ctx) => reportPost(ctx, fragmentId, reason, details));
}

export async function flagComment(
  commentId: string,
  reason: string,
  details: string,
): Promise<ActionResult> {
  return run((ctx) => reportComment(ctx, commentId, reason, details));
}

export async function reportCommunity(
  communityId: string,
  reason: string,
  details?: string,
): Promise<ActionResult> {
  return run((ctx) => reportCommunityAs(ctx, communityId, reason, details ?? null));
}

/** Report a profile (not exported: the forms use reportFromButton or POST /api/reports). */
function reportUser(reportedUserId: string, reason: string, details: string): Promise<ActionResult> {
  return run((ctx) => reportUserAccount(ctx, reportedUserId, reason, details));
}

/**
 * Shortcut: report a user as being under the 21+ minimum age.
 * Prefixes the reason with [UNDERAGE] so the admin queue can flag it prominently.
 */
export async function reportUnderage(
  reportedUserId: string,
  details: string,
): Promise<ActionResult> {
  return reportUser(
    reportedUserId,
    "[UNDERAGE] User appears to be under 21",
    details,
  );
}

/** The quick report button (src/components/report-button.tsx): images and profiles. */
export async function reportFromButton(
  type: "image" | "profile",
  targetId: string,
  reason: string,
): Promise<ActionResult> {
  if (type === "image") return run((ctx) => reportImage(ctx, targetId, reason));
  return reason === "Underage user"
    ? reportUnderage(targetId, "")
    : reportUser(targetId, reason, "");
}


"use server";

import { createClient } from "@/utils/supabase/server";
import { writeRateLimiter } from "@/utils/rate-limit";
import { after } from "next/server";
import {
  MAX_FLAG_DETAILS_LENGTH,
  countWords,
  isPostFlagReason,
  isTopPriorityFlagReason,
  minDetailWords,
} from "@/lib/reports";
import { pushStaffPriorityReport } from "@/lib/push/events";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ActionResult = {
  success: boolean;
  error?: string;
};

export async function flagFragment(
  fragmentId: string,
  reason: string,
  details: string,
): Promise<ActionResult> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Not authenticated" };
  }

  // Rate limit
  const { success: allowed } = await writeRateLimiter.limit(user.id);
  if (!allowed) {
    return { success: false, error: "Too many requests. Please slow down." };
  }

  if (typeof fragmentId !== "string" || !UUID_RE.test(fragmentId)) {
    return { success: false, error: "Post not found" };
  }
  // Reasons are a fixed list (src/lib/reports.ts). "worried" and "self_harm"
  // go to the top of /admin/reports and don't need a written explanation.
  if (!isPostFlagReason(reason)) {
    return { success: false, error: "Choose a reason" };
  }
  const trimmed = (details ?? "").trim();
  if (trimmed.length > MAX_FLAG_DETAILS_LENGTH) {
    return {
      success: false,
      error: `Details must be ${MAX_FLAG_DETAILS_LENGTH} characters or less`,
    };
  }
  if (countWords(trimmed) < minDetailWords(reason)) {
    return {
      success: false,
      error: `Please add at least ${minDetailWords(reason)} words of detail`,
    };
  }

  const { error } = await supabase.from("fragment_flags").insert({
    reporter_id: user.id,
    fragment_id: fragmentId,
    reason,
    details: trimmed || null,
  });

  if (error) {
    // Handle duplicate flag gracefully
    if (error.code === "23505") {
      return { success: false, error: "You have already flagged this post" };
    }
    console.error("Error flagging fragment:", error);
    return { success: false, error: "Failed to flag post" };
  }

  if (isTopPriorityFlagReason(reason)) {
    after(() =>
      pushStaffPriorityReport({
        title:
          reason === "worried"
            ? "Someone is worried about a user"
            : "Post reported as self-harm",
        body: "Top priority. Open /admin/reports.",
        // One push per post and reason, however many people report it.
        dedupeKey: `flag:${reason}:${fragmentId}`,
      }),
    );
  }

  return { success: true };
}

export async function reportUser(
  reportedUserId: string,
  reason: string,
  details: string,
): Promise<ActionResult> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Not authenticated" };
  }

  // Prevent self-report
  if (user.id === reportedUserId) {
    return { success: false, error: "You cannot report yourself" };
  }

  // Rate limit
  const { success: allowed } = await writeRateLimiter.limit(user.id);
  if (!allowed) {
    return { success: false, error: "Too many requests. Please slow down." };
  }

  if (!reason) {
    return { success: false, error: "A reason is required" };
  }

  const { error } = await supabase.from("user_reports").insert({
    reporter_id: user.id,
    reported_user_id: reportedUserId,
    reason,
    details: details || null,
  });

  if (error) {
    if (error.code === "23505") {
      return { success: false, error: "You have already reported this user" };
    }
    console.error("Error reporting user:", error);
    return { success: false, error: "Failed to report user" };
  }

  return { success: true };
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

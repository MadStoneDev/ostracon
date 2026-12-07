import { after } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { pushStaffPriorityReport } from "@/lib/push/events";

export type ImageModerationFlag = {
  image_url: string;
  uploaded_by: string;
  reason: string;
  risk_level: "low" | "medium" | "high" | "critical";
  sightengine_data: unknown;
  status: "pending" | "rejected";
};

/**
 * Queue an automatic image flag for /admin/reports. Server-only.
 *
 * Users can only file reports in their own name (migration 003), so automatic
 * flags are written with the service role. A pending flag for an image that
 * already has one is skipped: an avatar is checked once on upload and again
 * when the profile is saved. A failure is logged and never blocks the caller.
 */
export async function logImageModeration(flag: ImageModerationFlag) {
  try {
    const admin = createAdminClient();

    if (flag.status === "pending") {
      const { data: existing } = await admin
        .from("images_moderation")
        .select("id")
        .eq("image_url", flag.image_url)
        .eq("status", "pending")
        .limit(1);
      if (existing && existing.length > 0) return;
    }

    const { error } = await admin.from("images_moderation").insert({
      ...flag,
      reported_by: null,
    });
    if (error) {
      console.error("[images_moderation] insert failed:", error);
      return;
    }
    // Critical image flags are top priority in /admin/reports: tell staff.
    if (flag.status === "pending" && flag.risk_level === "critical") {
      after(() =>
        pushStaffPriorityReport({
          title: "Critical image flag",
          body: "Top priority. Open /admin/reports.",
          dedupeKey: `image:${flag.image_url}`.slice(0, 400),
        }),
      );
    }
  } catch (error) {
    console.error("[images_moderation] insert failed:", error);
  }
}

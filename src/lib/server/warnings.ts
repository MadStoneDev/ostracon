import { createAdminClient } from "@/utils/supabase/admin";
import { failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";

/**
 * Warnings staff gave a user (user_warnings, migrations 006 and 007). Users
 * read their own directly (RLS); marking one as seen goes through here
 * (users can't write the table). Shared by the web banner's server action
 * and POST /api/warnings/:id/acknowledge. Server only.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function acknowledgeWarning(
  ctx: WriteContext,
  warningId: string,
): Promise<{ success: true } | WriteFailure> {
  if (typeof warningId !== "string" || !UUID_RE.test(warningId)) {
    return failure("Warning not found", 404);
  }
  const { data, error } = await createAdminClient()
    .from("user_warnings")
    .update({ acknowledged_at: new Date().toISOString() })
    .eq("id", warningId)
    .eq("user_id", ctx.userId)
    .is("acknowledged_at", null)
    .select("id");
  if (error) {
    console.error("[warnings] acknowledge failed:", error);
    return failure("Couldn't save that. Try again.", 500);
  }
  if (!data || data.length === 0) {
    // Not theirs, or already acknowledged: say not found either way.
    const { data: own } = await ctx.supabase
      .from("user_warnings")
      .select("id")
      .eq("id", warningId)
      .maybeSingle();
    if (own) return { success: true };
    return failure("Warning not found", 404);
  }
  return { success: true };
}

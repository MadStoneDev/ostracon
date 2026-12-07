import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { isAuthorizedCron } from "@/lib/cron-auth";

/**
 * Delete the text of blocked DMs older than 90 days (purge_blocked_dm_text,
 * migration 005). Sender, conversation, category, time and review state are
 * kept, so repeat-sender history survives.
 *
 * Schedule: daily (Coolify Scheduled Task, see docs/RICHARD-CHECKLIST.md).
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isAuthorizedCron(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await createAdminClient().rpc("purge_blocked_dm_text", {
    p_older_than: "90 days",
  });
  if (error) {
    console.error("[cron] purge blocked DMs:", error);
    return NextResponse.json({ error: "Purge failed" }, { status: 500 });
  }
  return NextResponse.json({ purged: data ?? 0 });
}

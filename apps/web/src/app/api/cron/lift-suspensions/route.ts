import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { isAuthorizedCron } from "@/lib/cron-auth";

/**
 * End timed suspensions whose time is up (lift_expired_suspensions,
 * migration 006): the account goes back to active, with an audit row.
 *
 * Schedule: every 15 minutes (Coolify Scheduled Task, see
 * docs/RICHARD-CHECKLIST.md). Until it runs, an ended suspension already
 * stops restricting the user (packages/shared/src/account-access.ts).
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isAuthorizedCron(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await createAdminClient().rpc("lift_expired_suspensions");
  if (error) {
    console.error("[cron] lift suspensions:", error);
    return NextResponse.json({ error: "Lift failed" }, { status: 500 });
  }
  return NextResponse.json({ lifted: data ?? 0 });
}

import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { flushPendingPushes } from "@/lib/push/dispatch";

/**
 * Send pushes that were held back by batching (a user gets at most one push a
 * minute; the rest wait here and go out as one summary). Also drops pushes
 * waiting over a day and deletes sent rows after a week.
 *
 * Schedule: every minute (Coolify Scheduled Task, see
 * docs/RICHARD-CHECKLIST.md).
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isAuthorizedCron(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await flushPendingPushes());
  } catch (error) {
    console.error("[cron] push flush:", error);
    return NextResponse.json({ error: "Flush failed" }, { status: 500 });
  }
}

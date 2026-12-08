import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { sendOverdueSummary } from "@/lib/admin/alerts";

/**
 * Daily moderation summary: if any open item has waited more than 20 hours,
 * email support@ostracon.app a list (at most one email a day).
 *
 * Schedule: daily (Coolify Scheduled Task, see docs/RICHARD-CHECKLIST.md).
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isAuthorizedCron(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await sendOverdueSummary();
    return NextResponse.json(result);
  } catch (error) {
    console.error("[cron] moderation summary:", error);
    return NextResponse.json({ error: "Summary failed" }, { status: 500 });
  }
}

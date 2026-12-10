import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { refreshHotRanking } from "@/lib/server/hot";

/**
 * Rank Hot again and cache it in Valkey (src/lib/server/hot.ts). Hot also
 * ranks itself on the first read after five minutes, so this only keeps the
 * first reader from waiting.
 *
 * Schedule: every 5 minutes (Coolify Scheduled Task, see
 * docs/RICHARD-CHECKLIST.md).
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isAuthorizedCron(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const ranking = await refreshHotRanking();
    return NextResponse.json({ asOf: ranking.asOf, posts: ranking.items.length });
  } catch (error) {
    console.error("[cron] hot refresh:", error);
    return NextResponse.json({ error: "Refresh failed" }, { status: 500 });
  }
}

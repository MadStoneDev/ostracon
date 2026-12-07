import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cron-auth";
import { queuePushes } from "@/lib/push/dispatch";
import { PUSH_SETTING_FOR, type PushCategory } from "@/lib/push/push-policy";

/**
 * Internal: queue a push for one user (CRON_SECRET bearer). The app itself
 * calls src/lib/push/events.ts directly; this is for scripts and testing.
 * Settings, mutes and batching apply as for any push.
 * Body: { userId, category, title, body?, url?, tag? }
 */
export async function POST(request: Request) {
  if (!isAuthorizedCron(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { userId, category, title, body, url, tag } = await request.json();
    if (typeof userId !== "string" || typeof title !== "string" || !title) {
      return NextResponse.json(
        { error: "userId and title are required" },
        { status: 400 },
      );
    }
    if (typeof category !== "string" || !(category in PUSH_SETTING_FOR)) {
      return NextResponse.json(
        { error: `category must be one of ${Object.keys(PUSH_SETTING_FOR).join(", ")}` },
        { status: 400 },
      );
    }
    const path = typeof url === "string" && /^\/[^/]/.test(url) ? url : "/notifications";

    await queuePushes([
      {
        userId,
        category: category as PushCategory,
        title,
        body: typeof body === "string" ? body : "",
        url: path,
        tag: typeof tag === "string" ? tag : undefined,
      },
    ]);
    return NextResponse.json({ queued: true });
  } catch (error) {
    console.error("Error queueing push:", error);
    return NextResponse.json({ error: "Failed to queue push" }, { status: 500 });
  }
}

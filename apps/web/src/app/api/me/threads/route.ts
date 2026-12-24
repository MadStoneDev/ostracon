import { NextResponse } from "next/server";
import { readingRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError } from "@/lib/server/api";
import { listMyThreads } from "@/lib/server/series";

/**
 * GET /api/me/threads: your threads for Write's "Add to a thread" (F.39),
 * newest first, each with its parts, when the last went up and the next
 * part number. Only you can see them. See docs/api.md › Threads.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "profile-lists" });
  if ("response" in auth) return auth.response;
  try {
    const threads = await listMyThreads({ userId: auth.user.userId, supabase: auth.user.supabase });
    return NextResponse.json({ threads }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[me/threads]", error);
    return jsonError("Couldn't load your threads. Please try again.", 500);
  }
}

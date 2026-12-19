import { NextResponse } from "next/server";
import { readingRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError } from "@/lib/server/api";
import { listScheduled } from "@/lib/server/profile-tabs";
import { profileListLimit } from "@ostracon/shared/profile-tabs";

/**
 * GET /api/me/scheduled?cursor=&limit=: everything you've scheduled, soonest
 * first. Only you can see it. Change the time or cancel with PATCH
 * /api/posts/:id. See docs/api.md › Scheduled posts.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "profile-lists" });
  if ("response" in auth) return auth.response;
  const url = new URL(request.url);
  try {
    const page = await listScheduled(auth.user.supabase, auth.user.userId, {
      cursor: url.searchParams.get("cursor"),
      limit: profileListLimit(url.searchParams.get("limit")),
    });
    return NextResponse.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[me/scheduled]", error);
    return jsonError("Couldn't load your scheduled posts. Please try again.", 500);
  }
}

import { NextResponse } from "next/server";
import { readingRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError } from "@/lib/server/api";
import { listReacted } from "@/lib/server/profile-tabs";
import { profileListLimit } from "@ostracon/shared/profile-tabs";

/**
 * GET /api/me/reacted?cursor=&limit=: the posts you reacted to, newest
 * reaction first (my_reacted_posts, migration 020), as post ids with your
 * reaction. Only you can see it. See docs/api.md › Profiles.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "profile-lists" });
  if ("response" in auth) return auth.response;
  const url = new URL(request.url);
  try {
    const page = await listReacted(auth.user.supabase, {
      cursor: url.searchParams.get("cursor"),
      limit: profileListLimit(url.searchParams.get("limit")),
    });
    return NextResponse.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[me/reacted]", error);
    return jsonError("Couldn't load the posts you reacted to. Please try again.", 500);
  }
}

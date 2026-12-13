import { NextResponse } from "next/server";
import { readingRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError } from "@/lib/server/api";
import { listSaved } from "@/lib/server/saves";
import { profileListLimit } from "@ostracon/shared/profile-tabs";

/**
 * GET /api/me/saved?cursor=&limit=: your Saved posts, most recently saved
 * first (F.27). Only you can see them. See docs/api.md › Reactions › Saved.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "profile-lists" });
  if ("response" in auth) return auth.response;
  const url = new URL(request.url);
  try {
    const page = await listSaved(auth.user.supabase, auth.user.userId, {
      cursor: url.searchParams.get("cursor"),
      limit: profileListLimit(url.searchParams.get("limit")),
    });
    return NextResponse.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[me/saved]", error);
    return jsonError("Couldn't load your saved posts. Please try again.", 500);
  }
}

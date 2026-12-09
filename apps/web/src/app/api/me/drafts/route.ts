import { NextResponse } from "next/server";
import { readingRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError } from "@/lib/server/api";
import { listDrafts } from "@/lib/server/profile-tabs";
import { profileListLimit } from "@ostracon/shared/profile-tabs";

/**
 * GET /api/me/drafts?cursor=&limit=: your drafts (posts and story
 * chapters), most recently changed first. Only you can see them. See
 * docs/api.md › Profiles.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "profile-lists" });
  if ("response" in auth) return auth.response;
  const url = new URL(request.url);
  try {
    const page = await listDrafts(auth.user.supabase, auth.user.userId, {
      cursor: url.searchParams.get("cursor"),
      limit: profileListLimit(url.searchParams.get("limit")),
    });
    return NextResponse.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[me/drafts]", error);
    return jsonError("Couldn't load your drafts. Please try again.", 500);
  }
}

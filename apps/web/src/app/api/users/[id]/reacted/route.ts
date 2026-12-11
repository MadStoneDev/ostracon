import { NextResponse } from "next/server";
import { readingRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError } from "@/lib/server/api";
import { listReacted, reactedShown } from "@/lib/server/profile-tabs";
import { profileListLimit, SHOW_REACTED_COPY } from "@ostracon/shared/profile-tabs";

/**
 * GET /api/users/:id/reacted?cursor=&limit=: someone's Reacted tab, newest
 * reaction first, as post ids with their reaction (docs/api.md ›
 * Profiles). 403 with code "hidden" when they turned off "Show posts I've
 * reacted to"; the database function (profile_reacted_posts, migration
 * 024) refuses too, and leaves out posts you can't see and anyone either
 * side blocked. Your own id works like /api/me/reacted.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError("User not found", 404);
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "profile-lists" });
  if ("response" in auth) return auth.response;
  const own = id === auth.user.userId;
  if (!own && !(await reactedShown(auth.user.supabase, id))) {
    return jsonError(SHOW_REACTED_COPY.hidden, 403, { code: "hidden" });
  }
  const url = new URL(request.url);
  try {
    const page = await listReacted(auth.user.supabase, {
      cursor: url.searchParams.get("cursor"),
      limit: profileListLimit(url.searchParams.get("limit")),
      userId: own ? undefined : id,
    });
    return NextResponse.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[users/reacted]", error);
    return jsonError("Couldn't load the posts they reacted to. Please try again.", 500);
  }
}

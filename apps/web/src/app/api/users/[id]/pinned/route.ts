import { NextResponse } from "next/server";
import { readingRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError } from "@/lib/server/api";
import { pinnedPostIds } from "@/lib/server/pins";

/**
 * GET /api/users/:id/pinned: the ids of the posts pinned to someone's
 * profile, in order; none unless they're a supporter. Read the posts as
 * usual: one you can't see isn't there. See docs/api.md › Ostracon+.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "profile-lists" });
  if ("response" in auth) return auth.response;
  if (!isUuid(id)) return jsonError("User not found", 404);
  return NextResponse.json({ postIds: await pinnedPostIds(id) }, { headers: { "Cache-Control": "private, no-store" } });
}

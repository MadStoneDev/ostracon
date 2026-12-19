import { NextResponse } from "next/server";
import { readingRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError, respond } from "@/lib/server/api";
import { getStoryStats } from "@/lib/server/story-stats";

/**
 * GET /api/stories/:id/stats: readers per chapter, follows and completion,
 * for the story's author (supporters only). null means fewer than 5. See
 * docs/api.md › Ostracon+.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "plus" });
  if ("response" in auth) return auth.response;
  if (!isUuid(id)) return jsonError("Story not found", 404);
  const result = await getStoryStats(auth.user.userId, id);
  if (!result.success) return respond(result);
  return NextResponse.json(result.stats, { headers: { "Cache-Control": "private, no-store" } });
}

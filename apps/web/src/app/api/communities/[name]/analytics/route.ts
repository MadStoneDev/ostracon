import { NextResponse } from "next/server";
import { readingRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { respond } from "@/lib/server/api";
import { communityAnalytics } from "@/lib/server/community-moderation";

/**
 * GET /api/communities/:name/analytics: members, posts, reactions,
 * comments, engagement and top contributors (owners, admins and
 * moderators; F.28). See docs/api.md › Communities.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "community-mod" });
  if ("response" in auth) return auth.response;
  const result = await communityAnalytics(auth.user, name);
  if (!result.success) return respond(result);
  return NextResponse.json(
    { community: result.community, analytics: result.analytics },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

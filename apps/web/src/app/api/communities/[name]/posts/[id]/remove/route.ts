import { communityRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { readJsonBody, respond } from "@/lib/server/api";
import { removeCommunityPost } from "@/lib/server/community-moderation";

/**
 * POST /api/communities/:name/posts/:id/remove `{ "reason"?: "…" }`: a
 * community's moderators take down a post in it (F.28). See docs/api.md ›
 * Communities.
 */
export async function POST(request: Request, { params }: { params: Promise<{ name: string; id: string }> }) {
  const { name, id } = await params;
  const auth = await apiAuth(request, { rateLimit: communityRateLimiter, rateLimitKey: "mod" });
  if ("response" in auth) return auth.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const result = await removeCommunityPost(auth.user, name, id, parsed.body.reason);
  return result.success ? respond({ success: true, removed: true, resolved: result.resolved }) : respond(result);
}

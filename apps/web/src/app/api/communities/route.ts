import { NextResponse } from "next/server";
import { communityRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { readJsonBody, respond } from "@/lib/server/api";
import { createCommunity } from "@/lib/server/communities";

/**
 * POST /api/communities: start a community (the website's "Start a
 * community" and the app's, F.28). `name` (the URL name), `displayName`,
 * and optionally `description`, `category`, `joinType`, `rules`,
 * `avatarUrl` and `coverUrl` (your own uploads from POST /api/upload).
 * You become its owner and an admin. See docs/api.md › Communities.
 */
export async function POST(request: Request) {
  const auth = await apiAuth(request, { rateLimit: communityRateLimiter, rateLimitKey: "create" });
  if ("response" in auth) return auth.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const result = await createCommunity(auth.user, parsed.body);
  if (!result.success) return respond(result);
  return NextResponse.json(result.community, { status: 201 });
}

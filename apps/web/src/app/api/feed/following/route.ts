import { feedResponse } from "../_shared";

/**
 * GET /api/feed/following: newest first from people you follow, communities
 * you've joined and yourself. See docs/api.md.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return feedResponse(request, "following");
}

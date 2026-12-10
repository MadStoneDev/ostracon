import { feedResponse } from "../_shared";

/**
 * GET /api/feed/hot: the most reacted to and talked about in about the last
 * 24 hours, decaying with age; ranked every few minutes and cached. Leaves
 * out posts under review or removed, and the reader's blocks, mutes,
 * filtered tags and (without the opt-in) NSFW posts. See docs/api.md.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return feedResponse(request, "hot");
}

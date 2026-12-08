import { feedResponse } from "../_shared";

/**
 * GET /api/feed/discover: recent public posts ranked lightly by engagement
 * and freshness. See docs/api.md.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return feedResponse(request, "discover");
}

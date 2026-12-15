import { communityRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError, readJsonBody, respond } from "@/lib/server/api";
import { resolveCommunityReport } from "@/lib/server/community-moderation";
import { isCommunityReportKind } from "@ostracon/shared/community-admin";

/**
 * POST /api/communities/:name/reports/:kind/:id/resolve `{ "note"?: "…" }`:
 * close a report in the community's queue (`kind` is `auto` or `post`, as
 * the queue lists it). See docs/api.md › Communities.
 */
export async function POST(request: Request, { params }: { params: Promise<{ name: string; kind: string; id: string }> }) {
  const { name, kind, id } = await params;
  const auth = await apiAuth(request, { rateLimit: communityRateLimiter, rateLimitKey: "mod" });
  if ("response" in auth) return auth.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  if (!isCommunityReportKind(kind)) return jsonError("Report not found", 404);
  const result = await resolveCommunityReport(auth.user, name, kind, id, parsed.body.note);
  return result.success ? respond({ success: true, resolved: true }) : respond(result);
}

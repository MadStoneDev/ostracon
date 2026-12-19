import { NextResponse } from "next/server";
import { writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError, readJsonBody, respond } from "@/lib/server/api";
import { communityAccess, deleteCommunity, updateCommunity } from "@/lib/server/communities";

type Params = { params: Promise<{ name: string }> };

/**
 * PATCH /api/communities/:name: edit a community's settings, rules and
 * images (owners, admins and moderators). DELETE: delete it (admins); posts
 * scheduled in it go back to their writers' drafts.
 * See docs/api.md › Communities.
 */
export async function PATCH(request: Request, { params }: Params) {
  const { name } = await params;
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter, rateLimitKey: "community-edit" });
  if ("response" in auth) return auth.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const result = await updateCommunity(auth.user, name, parsed.body);
  if (!result.success) return respond(result);
  return NextResponse.json(result.community);
}

export async function DELETE(request: Request, { params }: Params) {
  const { name } = await params;
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter, rateLimitKey: "community-edit" });
  if ("response" in auth) return auth.response;
  const access = await communityAccess(auth.user, name);
  if (!access) return jsonError("Community not found", 404);
  if (access.role !== "admin") return jsonError("Only admins can delete communities", 403);

  const deleted = await deleteCommunity(access.community.id);
  if (!deleted.success) return respond(deleted);
  return NextResponse.json({ success: true });
}

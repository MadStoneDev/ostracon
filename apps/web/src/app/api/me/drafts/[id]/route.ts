import { NextResponse } from "next/server";
import { readingRateLimiter, writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError, respond } from "@/lib/server/api";
import { getDraft } from "@/lib/server/profile-tabs";
import { deletePost } from "@/lib/server/posts";

/**
 * GET /api/me/drafts/:id: one of your drafts with what the composer needs
 * to carry on with it. DELETE /api/me/drafts/:id: throw it away. Publish
 * one with PATCH /api/posts/:id { isDraft: false }. See docs/api.md ›
 * Profiles.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  const { id } = await params;
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "profile-lists" });
  if ("response" in auth) return auth.response;
  if (!isUuid(id)) return jsonError("Draft not found", 404);
  const draft = await getDraft(auth.user.supabase, auth.user.userId, id);
  if (!draft) return jsonError("Draft not found", 404);
  return NextResponse.json({ draft }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  if (!isUuid(id)) return jsonError("Draft not found", 404);
  // Only a draft of yours (published posts are deleted with DELETE /api/posts/:id).
  const draft = await getDraft(auth.user.supabase, auth.user.userId, id);
  if (!draft) return jsonError("Draft not found", 404);
  const result = await deletePost(auth.user, id);
  return result.success ? respond({ success: true, deleted: true }) : respond(result);
}

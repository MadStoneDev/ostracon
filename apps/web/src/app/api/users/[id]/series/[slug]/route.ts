import { NextResponse } from "next/server";
import { readingRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError } from "@/lib/server/api";
import { getThread } from "@/lib/server/series";

/**
 * GET /api/users/:id/series/:slug: one of someone's quick threads, its parts
 * in order and whether you follow it (the website's
 * /profile/:username/series/:slug; F.28). See docs/api.md › Posts.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string; slug: string }> }) {
  const { id, slug } = await params;
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "profile-lists" });
  if ("response" in auth) return auth.response;
  const thread = await getThread(auth.user, id, slug);
  if (!thread) return jsonError("Thread not found", 404);
  return NextResponse.json(thread, { headers: { "Cache-Control": "private, no-store" } });
}

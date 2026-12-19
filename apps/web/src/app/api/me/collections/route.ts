import { NextResponse } from "next/server";
import { readingRateLimiter, writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError, readJsonBody, respond } from "@/lib/server/api";
import { createCollection, listCollections } from "@/lib/server/collections";

/**
 * GET /api/me/collections?post=<id>: your collections (and which of them the
 * post is in). POST { name }: make one (supporters only). See docs/api.md ›
 * Ostracon+.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "profile-lists" });
  if ("response" in auth) return auth.response;
  const post = new URL(request.url).searchParams.get("post");
  if (post !== null && !isUuid(post)) return jsonError("Post not found", 404);
  try {
    const list = await listCollections(auth.user.supabase, auth.user.userId, post);
    return NextResponse.json(list, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[me/collections]", error);
    return jsonError("Couldn't load your collections. Please try again.", 500);
  }
}

export async function POST(request: Request) {
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  return respond(await createCollection(auth.user.userId, parsed.body.name), 201);
}

import { NextResponse } from "next/server";
import { apiCaller, jsonError, readJsonBody, respond } from "@/lib/server/api";
import { createStory, listUserStories } from "@/lib/server/stories";
import { storyFieldsFrom, storyListJson } from "./_shared";
import { appHidesNsfw } from "@/lib/server/app-sessions";

/**
 * GET /api/stories?userId=: a user's stories you can see (default: yours).
 * POST /api/stories: create a story. See docs/api.md.
 */
export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const userId = new URL(request.url).searchParams.get("userId") ?? caller.ctx.userId;
  if (!UUID_RE.test(userId)) return jsonError("userId must be a user id", 400);
  let stories = await listUserStories(caller.ctx.supabase, userId);
  // APP_NSFW=off: no NSFW stories in the apps but the author's own.
  if (appHidesNsfw(request, caller.ctx) && userId !== caller.ctx.userId) {
    stories = stories.filter((s) => !s.is_nsfw);
  }
  return NextResponse.json(
    { stories: stories.map(storyListJson) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const result = await createStory(caller.ctx, storyFieldsFrom(parsed.body));
  return result.success ? respond({ success: true, id: result.data.id }, 201) : respond(result);
}

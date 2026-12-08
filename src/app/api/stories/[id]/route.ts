import { NextResponse } from "next/server";
import { appHidesNsfw } from "@/lib/server/app-sessions";
import { apiCaller, jsonError, readJsonBody, respond } from "@/lib/server/api";
import { deleteStory, getStoryView, updateStory } from "@/lib/server/stories";
import { storyFieldsFrom, storyViewJson } from "../_shared";

/**
 * GET /api/stories/:id: the story, its chapters and your place in it.
 * PATCH /api/stories/:id: edit your story (fields left out keep their value).
 * DELETE /api/stories/:id: delete your story and all its chapters.
 * See docs/api.md.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const view = await getStoryView(caller.ctx.supabase, caller.ctx.userId, id);
  if (!view) return jsonError("Story not found", 404);
  // APP_NSFW=off: an NSFW story isn't there for the apps (but its author).
  if (view.story.is_nsfw && view.story.user_id !== caller.ctx.userId && appHidesNsfw(request, caller.ctx)) {
    return jsonError("Story not found", 404);
  }
  return NextResponse.json(storyViewJson(view), {
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const result = await updateStory(caller.ctx, id, storyFieldsFrom(parsed.body));
  return result.success ? respond({ success: true, id }) : respond(result);
}

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const result = await deleteStory(caller.ctx, id);
  return result.success ? respond({ success: true, deleted: true }) : respond(result);
}

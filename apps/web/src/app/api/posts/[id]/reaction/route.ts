import { apiCaller, jsonError, readJsonBody, respond } from "@/lib/server/api";
import { getPostReactions, setPostReaction } from "@/lib/server/reactions";

/**
 * GET /api/posts/:id/reaction: the post's reaction set, counts and yours.
 * PUT /api/posts/:id/reaction: { "reaction": "vent.hug" } sets (or switches
 * to) that reaction. DELETE removes yours. See docs/api.md.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  return respond(await getPostReactions(caller.ctx, id));
}

export async function PUT(request: Request, { params }: Params) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const reaction = parsed.body.reaction;
  if (typeof reaction !== "string" || !reaction) {
    return jsonError("reaction is required (e.g. \"vent.hug\")", 400);
  }
  return respond(await setPostReaction(caller.ctx, id, reaction));
}

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  return respond(await setPostReaction(caller.ctx, id, null));
}

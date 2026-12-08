import { NextResponse } from "next/server";
import { apiCaller, readJsonBody, respond } from "@/lib/server/api";
import { readingProgress, saveReadingProgress } from "@/lib/server/stories";

/**
 * GET /api/stories/:id/progress: where you are in a story.
 * PUT /api/stories/:id/progress {"chapterId", "position", "read"?}: save it.
 * See docs/api.md.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const progress = await readingProgress(caller.ctx.supabase, caller.ctx.userId, id);
  return NextResponse.json(progress, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(request: Request, { params }: Params) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const result = await saveReadingProgress(caller.ctx, id, parsed.body);
  return result.success ? respond({ success: true, read: result.read }) : respond(result);
}

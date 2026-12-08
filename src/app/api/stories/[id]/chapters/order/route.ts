import { apiCaller, readJsonBody, respond } from "@/lib/server/api";
import { reorderChapters } from "@/lib/server/stories";

/**
 * PUT /api/stories/:id/chapters/order {"chapterIds": [...]}: put your
 * story's chapters in this order (every chapter, once each). See docs/api.md.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PUT(request: Request, { params }: Params) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const result = await reorderChapters(caller.ctx, id, parsed.body.chapterIds);
  return result.success
    ? respond({ success: true, chapterIds: parsed.body.chapterIds })
    : respond(result);
}

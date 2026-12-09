import { apiCaller, respond } from "@/lib/server/api";
import { getPostPeople } from "@/lib/server/post-people";

/**
 * GET /api/posts/:id/people?tab=comments|<reaction key>&cursor=&limit=:
 * who commented on the post, or reacted with one reaction, newest first,
 * with each tab's count. Leaves out accounts you blocked or muted. See
 * docs/api.md.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const url = new URL(request.url);
  return respond(
    await getPostPeople(caller.ctx, id, {
      tab: url.searchParams.get("tab"),
      cursor: url.searchParams.get("cursor"),
      limit: url.searchParams.get("limit"),
    }),
  );
}

import { NextResponse } from "next/server";
import { apiCaller, jsonError } from "@/lib/server/api";
import { loadFeed } from "@/lib/server/feeds";
import { feedPageSize, type FeedTab } from "@/lib/feeds";

/** GET handler for one feed tab: ?cursor=&limit=. See docs/api.md. */
export async function feedResponse(request: Request, tab: FeedTab) {
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const url = new URL(request.url);
  const page = await loadFeed(
    caller.ctx.supabase,
    caller.ctx.userId,
    tab,
    url.searchParams.get("cursor"),
    feedPageSize(url.searchParams.get("limit")),
  );
  if ("error" in page) return jsonError(page.error, 500);
  return NextResponse.json(page, { headers: { "Cache-Control": "private, no-store" } });
}

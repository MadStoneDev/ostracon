import { NextResponse } from "next/server";
import { apiCaller, jsonError, readJsonBody } from "@/lib/server/api";
import { feedTabFor, saveFeedTab } from "@/lib/server/feeds";
import { isFeedTab } from "@ostracon/shared/feeds";

/**
 * GET /api/feed/tab: the feed tab to open (last picked, or the default).
 * PUT /api/feed/tab {"tab": "following" | "hot" | "discover"}: remember a pick.
 * See docs/api.md.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const tab = await feedTabFor(caller.ctx.supabase, caller.ctx.userId);
  return NextResponse.json({ tab }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(request: Request) {
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const tab = parsed.body.tab;
  if (!isFeedTab(tab)) return jsonError('tab must be "following", "hot" or "discover"', 400);
  const ok = await saveFeedTab(caller.ctx.supabase, caller.ctx.userId, tab);
  return ok ? NextResponse.json({ tab }) : jsonError("Couldn't save that", 500);
}

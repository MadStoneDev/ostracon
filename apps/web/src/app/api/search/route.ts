import { NextResponse } from "next/server";
import { searchRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { appHidesNsfw } from "@/lib/server/app-sessions";
import { loadSearch } from "@/lib/server/search";
import { normaliseQuery, parseSearchTab } from "@ostracon/shared/search";

/**
 * GET /api/search?q=&tab=all|people|posts|stories|communities|tags
 * (docs/api.md): the web's search (loadSearch), read as the caller so RLS
 * applies, with the same blocks, mutes, blocked tags and NSFW opt-in.
 * Explicit tags are never returned here. NSFW in the native apps follows
 * APP_NSFW (src/lib/app-nsfw.ts): the web's opt-in by default, none at all
 * with "off".
 */
export async function GET(request: Request) {
  const auth = await apiAuth(request, { rateLimit: searchRateLimiter });
  if ("response" in auth) return auth.response;
  const { userId, supabase } = auth.user;

  const params = new URL(request.url).searchParams;
  const query = normaliseQuery(params.get("q"));
  const tab = parseSearchTab(params.get("tab"));

  try {
    const results = await loadSearch(supabase, userId, query, tab, {
      excludeExplicitTags: true,
      noNsfw: appHidesNsfw(request, auth.user, params.get("client")),
    });
    return NextResponse.json(
      { query, tab, ...results },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    console.error("[api/search] failed:", error);
    return NextResponse.json({ error: "Search failed. Please try again." }, { status: 500 });
  }
}

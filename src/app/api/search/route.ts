import { NextResponse } from "next/server";
import { searchRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { isAppRequest } from "@/lib/api-access";
import { loadSearch } from "@/lib/server/search";
import { normaliseQuery, parseSearchTab } from "@/lib/search";

/**
 * GET /api/search?q=&tab=all|people|posts|stories|communities|tags
 * (docs/api.md): the web's search (loadSearch), read as the caller so RLS
 * applies, with the same blocks, mutes, blocked tags and NSFW opt-in.
 * Explicit tags are never returned here. The native apps
 * (`X-Ostracon-Client: ios|android` or `client=app`) get no NSFW results
 * whatever the opt-in.
 */
export async function GET(request: Request) {
  const auth = await apiAuth(request, { rateLimit: searchRateLimiter });
  if ("response" in auth) return auth.response;
  const { userId, supabase } = auth.user;

  const params = new URL(request.url).searchParams;
  const query = normaliseQuery(params.get("q"));
  const tab = parseSearchTab(params.get("tab"));
  const app = isAppRequest(request.headers.get("x-ostracon-client"), params.get("client"));

  try {
    const results = await loadSearch(supabase, userId, query, tab, {
      excludeExplicitTags: true,
      noNsfw: app,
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

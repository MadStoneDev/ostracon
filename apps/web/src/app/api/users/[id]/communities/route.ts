import { NextResponse } from "next/server";
import { readingRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError } from "@/lib/server/api";
import { appHidesNsfw } from "@/lib/server/app-sessions";
import { listUserCommunities } from "@/lib/server/profiles";
import { blockedEitherWay } from "@/lib/server/relationships";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";

/**
 * GET /api/users/:handle/communities: the communities someone is in (a
 * profile's Communities tab), as the web's profile shows them. Read as the
 * caller, so row-level security applies; NSFW ones only for the person
 * themselves or a viewer who opted in (and never in an app with APP_NSFW
 * "off"); nothing across a block either way. See docs/api.md › Profiles.
 *
 * The folder is [id] because the routes beside it (follow, block, mute) take
 * a user id at this level; here the segment is a username.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "profile-lists" });
  if ("response" in auth) return auth.response;
  const { userId, supabase } = auth.user;
  const handle = decodeURIComponent((await params).id).replace(/^@/, "").trim();
  if (!handle || handle.length > 50) return jsonError("Profile not found", 404);

  try {
    const { data: row } = await supabase.from("profiles").select("id").eq("username", handle).maybeSingle();
    const targetId = (row?.id as string | undefined) ?? null;
    if (!targetId || isAnonymousAuthor(targetId)) return jsonError("Profile not found", 404);

    const own = targetId === userId;
    if (!own && (await blockedEitherWay(userId, targetId))) {
      return NextResponse.json({ communities: [] }, { headers: { "Cache-Control": "private, no-store" } });
    }

    let includeNsfw = own;
    if (!own && !appHidesNsfw(request, auth.user)) {
      const { data: priv } = await supabase
        .from("profile_private")
        .select("show_nsfw")
        .eq("user_id", userId)
        .maybeSingle();
      includeNsfw = !!(priv as { show_nsfw?: boolean } | null)?.show_nsfw;
    }

    const communities = await listUserCommunities(supabase, targetId, { includeNsfw });
    return NextResponse.json(
      {
        communities: communities.map((c) => ({
          id: c.id,
          name: c.name,
          displayName: c.display_name,
          description: c.description,
          avatarUrl: c.avatar_url,
          memberCount: c.member_count ?? 0,
          isNsfw: c.is_nsfw,
          role: c.role,
        })),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    console.error("[users/communities]", error);
    return jsonError("Couldn't load their communities. Please try again.", 500);
  }
}

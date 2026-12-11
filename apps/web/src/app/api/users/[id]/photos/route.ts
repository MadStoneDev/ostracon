import { NextResponse } from "next/server";
import { readingRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError } from "@/lib/server/api";
import { listProfilePhotos } from "@/lib/server/profile-photos";
import { MAX_PROFILE_PHOTOS } from "@ostracon/shared/profile-photos";

/**
 * GET /api/users/:id/photos: someone's profile photos, in order
 * (docs/api.md › Profile photos). Read as you, so the database decides:
 * none across a block, for an account that isn't active, or for a private
 * profile you don't follow.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError("User not found", 404);
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "profile-photos" });
  if ("response" in auth) return auth.response;
  try {
    const photos = await listProfilePhotos(auth.user.supabase, id);
    return NextResponse.json({ photos, max: MAX_PROFILE_PHOTOS }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[users/photos]", error);
    return jsonError("Couldn't load the photos. Please try again.", 500);
  }
}

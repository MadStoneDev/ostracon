import { NextResponse } from "next/server";
import { readingRateLimiter, writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth, isUuid } from "@/lib/server/api-auth";
import { jsonError, readJsonBody, respond } from "@/lib/server/api";
import { deleteCollection, getCollection, renameCollection } from "@/lib/server/collections";
import { hasPerk } from "@/lib/server/entitlements";
import { listSaved } from "@/lib/server/saves";
import { profileListLimit } from "@ostracon/shared/profile-tabs";

/**
 * GET /api/me/collections/:id?cursor=&limit=: what's in it, as GET
 * /api/me/saved, with its name. PATCH { name } renames it, DELETE deletes it
 * (its posts stay saved): supporters only. See docs/api.md › Ostracon+.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  const { id } = await params;
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "profile-lists" });
  if ("response" in auth) return auth.response;
  if (!isUuid(id)) return jsonError("Collection not found", 404);
  const { supabase, userId } = auth.user;
  const url = new URL(request.url);
  try {
    const collection = await getCollection(supabase, userId, id);
    if (!collection) return jsonError("Collection not found", 404);
    const [page, allowed] = await Promise.all([
      listSaved(supabase, userId, {
        collectionId: id,
        cursor: url.searchParams.get("cursor"),
        limit: profileListLimit(url.searchParams.get("limit")),
      }),
      hasPerk(userId, "collections"),
    ]);
    return NextResponse.json(
      { ...collection, readOnly: !allowed, ...page },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    console.error("[me/collections/id]", error);
    return jsonError("Couldn't load that collection. Please try again.", 500);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  if (!isUuid(id)) return jsonError("Collection not found", 404);
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  return respond(await renameCollection(auth.user.userId, id, parsed.body.name));
}

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter });
  if ("response" in auth) return auth.response;
  if (!isUuid(id)) return jsonError("Collection not found", 404);
  return respond(await deleteCollection(auth.user.userId, id));
}

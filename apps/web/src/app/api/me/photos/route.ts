import { NextResponse } from "next/server";
import { readingRateLimiter, writeRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError, respond } from "@/lib/server/api";
import { addProfilePhoto, listProfilePhotos } from "@/lib/server/profile-photos";
import { MAX_UPLOAD_BYTES, uploadErrorText } from "@ostracon/shared/uploads";
import { MAX_PROFILE_PHOTOS } from "@ostracon/shared/profile-photos";

/**
 * Your profile photos (docs/api.md › Profile photos, migration 024).
 * GET /api/me/photos: yours, in order, with `max` (6).
 * POST /api/me/photos: add one. Multipart form data: `file` (JPEG, PNG,
 * GIF or WebP, up to 10 MB) and optionally `alt`. The image is checked
 * with the profile photo policy before it's stored; a refusal has a `code`
 * (too_large, wrong_type, limit, rejected with `rules`, unchecked,
 * storage, bad_request) and a message saying which rule was broken.
 * Session cookie or Bearer, the account rules and a rate limit (apiAuth).
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiAuth(request, { rateLimit: readingRateLimiter, rateLimitKey: "profile-photos" });
  if ("response" in auth) return auth.response;
  try {
    const photos = await listProfilePhotos(auth.user.supabase, auth.user.userId);
    return NextResponse.json({ photos, max: MAX_PROFILE_PHOTOS }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[me/photos]", error);
    return jsonError("Couldn't load your photos. Please try again.", 500);
  }
}

export async function POST(request: Request) {
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter, rateLimitKey: "upload" });
  if ("response" in auth) return auth.response;

  const declared = Number(request.headers.get("content-length") ?? "0");
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    const tooBig = declared > MAX_UPLOAD_BYTES;
    return tooBig
      ? jsonError(uploadErrorText("too_large", "photo"), 413, { code: "too_large" })
      : jsonError("Send the photo as multipart/form-data", 400, { code: "bad_request" });
  }
  const file = form.get("file");
  if (!file || typeof file === "string") return jsonError("No file provided", 400, { code: "bad_request" });
  const alt = form.get("alt");
  if (file.size > MAX_UPLOAD_BYTES) return jsonError(uploadErrorText("too_large", "photo"), 413, { code: "too_large" });

  const result = await addProfilePhoto(
    auth.user.supabase,
    auth.user.userId,
    { bytes: new Uint8Array(await file.arrayBuffer()), size: file.size },
    typeof alt === "string" ? alt : null,
  );
  return respond(result, 201);
}

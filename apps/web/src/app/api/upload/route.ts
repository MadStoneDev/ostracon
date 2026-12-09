import { NextResponse } from "next/server";
import { apiAuth } from "@/lib/server/api-auth";
import { writeRateLimiter } from "@/utils/rate-limit";
import { uploadToR2, generateFileKey, type R2Bucket } from "@/lib/r2";
import { moderateImageBuffer } from "@/utils/sightengine";
import { logImageModeration } from "@/utils/image-moderation-log";
import { isAllowedUploadPrefix } from "@ostracon/shared/message-rules";
import {
  AUDIO_UPLOAD_TYPES,
  MAX_UPLOAD_BYTES,
  UPLOAD_TARGETS,
  sniffImageType,
  uploadErrorText,
  uploadExtension,
  type UploadErrorCode,
  type UploadKind,
} from "@ostracon/shared/uploads";

/**
 * POST /api/upload: store a file in R2 (docs/api.md › Uploads).
 * Multipart form data: `file`, `prefix` (avatars, covers, photos, messages,
 * voice, story-covers) and optionally `bucket` (the prefix decides it).
 *
 * Images are recognised from their bytes (not the name or declared type)
 * and checked with Sightengine before they are stored: a rejected or
 * uncheckable image is refused and never reaches R2. Every refusal has a
 * `code` (too_large, wrong_type, rejected, unchecked, storage, bad_request)
 * and a message saying what went wrong (packages/shared/src/uploads.ts).
 *
 * Session cookie or Bearer token (native apps), with the account rules and
 * a rate limit (src/lib/server/api-auth.ts).
 */

const KIND_BY_PREFIX: Record<string, UploadKind> = Object.fromEntries(
  (Object.entries(UPLOAD_TARGETS) as [UploadKind, (typeof UPLOAD_TARGETS)[UploadKind]][]).map(([kind, t]) => [t.prefix, kind]),
);

const LOG_LABEL: Record<UploadKind, string> = {
  avatar: "Avatar",
  cover: "Cover",
  photo: "Photo",
  "message-image": "DM image",
  voice: "Voice note",
  "story-cover": "Story cover",
};

function refuse(code: UploadErrorCode, kind: UploadKind, status: number, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: uploadErrorText(code, kind, (extra.reasons as string[]) ?? []), code, ...extra }, { status });
}

export async function POST(request: Request) {
  const auth = await apiAuth(request, { rateLimit: writeRateLimiter, rateLimitKey: "upload" });
  if ("response" in auth) return auth.response;
  const userId = auth.user.userId;

  // A body over the limit may arrive cut short; say so rather than "bad form".
  const declared = Number(request.headers.get("content-length") ?? "0");
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    const tooBig = declared > MAX_UPLOAD_BYTES;
    return NextResponse.json(
      tooBig
        ? { error: uploadErrorText("too_large", "photo"), code: "too_large" }
        : { error: "Send the file as multipart/form-data", code: "bad_request" },
      { status: tooBig ? 413 : 400 },
    );
  }

  const prefix = typeof formData.get("prefix") === "string" ? (formData.get("prefix") as string) : "";
  const kind = isAllowedUploadPrefix(prefix) ? KIND_BY_PREFIX[prefix] : undefined;
  if (!kind) {
    return NextResponse.json({ error: "Invalid upload path", code: "bad_request" }, { status: 400 });
  }
  const target = UPLOAD_TARGETS[kind];
  const sentBucket = formData.get("bucket");
  if (sentBucket !== null && sentBucket !== "ostracon-avatars" && sentBucket !== "ostracon-images") {
    return NextResponse.json({ error: "Invalid bucket", code: "bad_request" }, { status: 400 });
  }

  const file = formData.get("file");
  if (!file || typeof file === "string") {
    return NextResponse.json({ error: "No file provided", code: "bad_request" }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) return refuse("too_large", kind, 413);
  if (file.size === 0) return NextResponse.json({ error: "The file is empty", code: "bad_request" }, { status: 400 });

  const bytes = new Uint8Array(await file.arrayBuffer());

  // What it really is: images by their bytes, audio by an allowed type.
  let contentType: string;
  if (target.media === "image") {
    const sniffed = sniffImageType(bytes);
    if (!sniffed || !["image/jpeg", "image/png", "image/gif", "image/webp"].includes(sniffed)) {
      return refuse("wrong_type", kind, 415);
    }
    contentType = sniffed;
  } else {
    const declaredType = (file.type || "").toLowerCase().split(";")[0].trim();
    if (!(AUDIO_UPLOAD_TYPES as readonly string[]).includes(declaredType) || sniffImageType(bytes)) {
      return refuse("wrong_type", kind, 415);
    }
    contentType = declaredType;
  }

  const key = generateFileKey(userId, `upload.${uploadExtension(contentType)}`, target.prefix);
  const buffer = Buffer.from(bytes);
  let pendingReview: { reasons: string[]; riskLevel: "low" | "medium" | "high" | "critical"; rawData: unknown } | null = null;

  if (target.media === "image") {
    const mod = await moderateImageBuffer(bytes, `upload.${uploadExtension(contentType)}`, contentType);
    if (mod.unchecked) return refuse("unchecked", kind, 503);
    if (mod.blocked) {
      // Not stored. Log the attempt (no image URL exists) for moderators.
      await logImageModeration({
        image_url: `rejected:${target.prefix}:${key}`,
        uploaded_by: userId,
        reason: `${LOG_LABEL[kind]} rejected: ${mod.reasons.join(", ")}`,
        risk_level: mod.riskLevel,
        sightengine_data: mod.rawData,
        status: "rejected",
      });
      return refuse("rejected", kind, 422, { rejected: true, reasons: mod.reasons });
    }
    if (mod.flagged) pendingReview = { reasons: mod.reasons, riskLevel: mod.riskLevel, rawData: mod.rawData };
  }

  let url: string;
  try {
    ({ url } = await uploadToR2(target.bucket as R2Bucket, key, buffer, contentType));
  } catch (error) {
    console.error("[upload] R2 write failed:", error);
    return refuse("storage", kind, 502);
  }

  if (pendingReview) {
    // Allowed, but queued for a moderator.
    await logImageModeration({
      image_url: url,
      uploaded_by: userId,
      reason: `${LOG_LABEL[kind]}: ${pendingReview.reasons.join(", ")}`,
      risk_level: pendingReview.riskLevel,
      sightengine_data: pendingReview.rawData,
      status: "pending",
    });
  }

  return NextResponse.json({ url, key, bucket: target.bucket, checked: target.media === "image" });
}

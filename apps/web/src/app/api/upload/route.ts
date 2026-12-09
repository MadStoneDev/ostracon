import { NextResponse } from "next/server";
import { apiAuth } from "@/lib/server/api-auth";
import { writeRateLimiter } from "@/utils/rate-limit";
import { uploadToR2, generateFileKey, type R2Bucket } from "@/lib/r2";
import { moderateImageBuffer } from "@/utils/sightengine";
import { logImageModeration } from "@/utils/image-moderation-log";
import {
  DM_IMAGE_PREFIX,
  DM_VOICE_PREFIX,
  STORY_COVER_PREFIX,
  isAllowedUploadPrefix,
} from "@ostracon/shared/message-rules";

/**
 * Upload a file to R2.
 * Accepts multipart form data with: file, bucket, prefix (optional).
 *
 * DM images (prefix "messages") and story covers (prefix "story-covers")
 * are checked with Sightengine before they are stored: a rejected or
 * uncheckable image is refused and never reaches R2.
 *
 * Session cookie or Bearer token (native apps), with the account rules and
 * a rate limit (src/lib/server/api-auth.ts).
 */
export async function POST(request: Request) {
  try {
    const auth = await apiAuth(request, { rateLimit: writeRateLimiter, rateLimitKey: "upload" });
    if ("response" in auth) return auth.response;
    const user = { id: auth.user.userId };

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: "Send the file as multipart/form-data" }, { status: 400 });
    }
    const file = formData.get("file") as File | null;
    const bucket = (formData.get("bucket") as string) || "ostracon-images";
    const prefix = (formData.get("prefix") as string) || "";

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    // Validate bucket name
    if (bucket !== "ostracon-avatars" && bucket !== "ostracon-images") {
      return NextResponse.json({ error: "Invalid bucket" }, { status: 400 });
    }

    // Validate file size (10MB max)
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { error: "File too large (max 10MB)" },
        { status: 400 },
      );
    }

    // Validate file type
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/gif",
      "image/webp",
      "audio/mpeg",
      "audio/webm",
    ];
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json(
        { error: "File type not allowed" },
        { status: 400 },
      );
    }

    if (!isAllowedUploadPrefix(prefix)) {
      return NextResponse.json({ error: "Invalid upload path" }, { status: 400 });
    }

    const isImage = file.type.startsWith("image/");
    const checkFirst = prefix === DM_IMAGE_PREFIX || prefix === STORY_COVER_PREFIX;
    const what = prefix === STORY_COVER_PREFIX ? "Story cover" : "DM image";
    if (checkFirst && (!isImage || bucket !== "ostracon-images")) {
      return NextResponse.json(
        { error: "Only images can be attached here" },
        { status: 400 },
      );
    }
    if (prefix === DM_VOICE_PREFIX && file.type.startsWith("image/")) {
      return NextResponse.json(
        { error: "Only audio can be attached here" },
        { status: 400 },
      );
    }

    const key = generateFileKey(user.id, file.name, prefix);
    const buffer = Buffer.from(await file.arrayBuffer());

    if (checkFirst) {
      const mod = await moderateImageBuffer(buffer, file.name, file.type);
      if (mod.unchecked) {
        return NextResponse.json(
          { error: "We couldn't check this image right now. Please try again." },
          { status: 503 },
        );
      }
      if (mod.blocked) {
        // Not stored. Log the attempt (no image URL exists) for moderators.
        await logImageModeration({
          image_url: `rejected:${prefix === STORY_COVER_PREFIX ? "story-cover" : "dm"}:${key}`,
          uploaded_by: user.id,
          reason: `${what} rejected: ${mod.reasons.join(", ")}`,
          risk_level: mod.riskLevel,
          sightengine_data: mod.rawData,
          status: "rejected",
        });
        return NextResponse.json(
          {
            error:
              (prefix === STORY_COVER_PREFIX
                ? "This image can't be used as a cover: "
                : "This image can't be sent: ") + mod.reasons.join(", "),
            rejected: true,
          },
          { status: 422 },
        );
      }
      if (mod.flagged) {
        const { url } = await uploadToR2(
          bucket as R2Bucket,
          key,
          buffer,
          file.type,
        );
        await logImageModeration({
          image_url: url,
          uploaded_by: user.id,
          reason: `${what}: ${mod.reasons.join(", ")}`,
          risk_level: mod.riskLevel,
          sightengine_data: mod.rawData,
          status: "pending",
        });
        return NextResponse.json({ url, key, bucket });
      }
    }

    const { url } = await uploadToR2(
      bucket as R2Bucket,
      key,
      buffer,
      file.type,
    );

    return NextResponse.json({ url, key, bucket });
  } catch (error) {
    console.error("Upload error:", error);
    return NextResponse.json(
      { error: "Failed to upload file" },
      { status: 500 },
    );
  }
}

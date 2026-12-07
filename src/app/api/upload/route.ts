import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { uploadToR2, generateFileKey, type R2Bucket } from "@/lib/r2";
import { moderateImageBuffer } from "@/utils/sightengine";
import { createAdminClient } from "@/utils/supabase/admin";
import {
  DM_IMAGE_PREFIX,
  DM_VOICE_PREFIX,
  isAllowedUploadPrefix,
} from "@/lib/messages/message-rules";

/**
 * Upload a file to R2.
 * Accepts multipart form data with: file, bucket, prefix (optional).
 *
 * DM images (prefix "messages") are checked with Sightengine before they are
 * stored: a rejected or uncheckable image is refused and never reaches R2.
 */
export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const formData = await request.formData();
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
    if (prefix === DM_IMAGE_PREFIX && (!isImage || bucket !== "ostracon-images")) {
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

    if (prefix === DM_IMAGE_PREFIX) {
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
          image_url: `rejected:dm:${key}`,
          uploaded_by: user.id,
          reported_by: null,
          reason: `DM image rejected: ${mod.reasons.join(", ")}`,
          risk_level: mod.riskLevel,
          sightengine_data: mod.rawData,
          status: "rejected",
        });
        return NextResponse.json(
          {
            error: "This image can't be sent: " + mod.reasons.join(", "),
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
          reported_by: null,
          reason: `DM image: ${mod.reasons.join(", ")}`,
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

/**
 * Users have no INSERT policy on images_moderation, so the queue row is
 * written with the service role. A logging failure never blocks the upload
 * decision.
 */
async function logImageModeration(row: {
  image_url: string;
  uploaded_by: string;
  reported_by: string | null;
  reason: string;
  risk_level: string;
  sightengine_data: unknown;
  status: "pending" | "rejected";
}) {
  try {
    const { error } = await createAdminClient()
      .from("images_moderation")
      .insert(row);
    if (error) console.error("[upload] images_moderation insert failed:", error);
  } catch (error) {
    console.error("[upload] images_moderation insert failed:", error);
  }
}

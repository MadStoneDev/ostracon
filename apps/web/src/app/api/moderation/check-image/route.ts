import { apiCaller, callerUser } from "@/lib/server/api";
import { NextResponse } from "next/server";
import { moderateImage } from "@/utils/sightengine";
import { writeRateLimiter } from "@/utils/rate-limit";
import { logImageModeration } from "@/utils/image-moderation-log";
import { isOwnProfileImageUpload } from "@ostracon/shared/message-rules";
import { r2PublicBases } from "@/lib/r2-url";

/**
 * Check a just-uploaded avatar, cover or profile photo with Sightengine.
 * Flagged and blocked images are queued for /admin/reports with the service
 * role (users can't write automatic flags). Only the caller's own uploads are
 * accepted, so this can't be used to check, or queue, arbitrary URLs.
 */
export async function POST(request: Request) {
  try {
    const caller = await apiCaller(request);
    if ("response" in caller) return caller.response;
    const { user } = callerUser(caller.ctx);

    const { success: allowed } = await writeRateLimiter.limit(user.id);
    if (!allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please slow down." },
        { status: 429 },
      );
    }

    const { imageUrl, context } = await request.json();

    if (!imageUrl || typeof imageUrl !== "string") {
      return NextResponse.json(
        { error: "Image URL is required" },
        { status: 400 },
      );
    }

    if (
      !isOwnProfileImageUpload(
        imageUrl,
        r2PublicBases(),
        user.id,
      )
    ) {
      console.warn("[check-image] refused a URL that isn't the caller's upload");
      return NextResponse.json({ error: "Image not allowed" }, { status: 400 });
    }

    const result = await moderateImage(imageUrl);

    // If flagged or blocked, log to moderation queue
    if (result.flagged || result.blocked) {
      const label =
        context === "avatar"
          ? "Avatar"
          : context === "cover" || context === "cover_photo"
            ? "Cover"
            : context === "profile_photo"
              ? "Photo"
              : "Image";
      await logImageModeration({
        image_url: imageUrl,
        uploaded_by: user.id,
        reason: `${label}: ${result.reasons.join(", ")}`,
        risk_level: result.riskLevel,
        sightengine_data: result.rawData,
        status: result.blocked ? "rejected" : "pending",
      });
    }

    return NextResponse.json({
      blocked: result.blocked,
      flagged: result.flagged,
      nsfw: result.nsfw,
      riskLevel: result.riskLevel,
      reasons: result.reasons,
    });
  } catch (error) {
    console.error("Error checking image:", error);
    return NextResponse.json(
      { error: "Failed to check image" },
      { status: 500 },
    );
  }
}

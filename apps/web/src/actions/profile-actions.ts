"use server";

import { writeRateLimiter } from "@/utils/rate-limit";
import { revalidatePath } from "next/cache";
import { cookieWriteContext } from "@/lib/server/write-auth";
import { editProfile, type SavedProfile } from "@/lib/server/profile";

type ActionResult = {
  success: boolean;
  error?: string;
  /** The profile as saved (what to show straight away). */
  profile?: SavedProfile;
};

/** Profile edits (src/lib/server/profile.ts; PATCH /api/profile runs the same code). */
export async function updateProfile(data: {
  /** Empty clears it. Checked with the text moderation (migration 011). */
  displayName?: string;
  bio?: string;
  avatar_url?: string;
  cover_url?: string;
}): Promise<ActionResult> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { success: false, error: "Not authenticated" };

  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) {
    return { success: false, error: "Too many requests. Please slow down." };
  }

  const result = await editProfile(ctx, {
    displayName: data.displayName,
    bio: data.bio,
    avatarUrl: data.avatar_url,
    coverUrl: data.cover_url,
  });
  if (!result.success) return { success: false, error: result.error };

  // The profile page itself (F.19: only /profile, the redirect, was
  // revalidated, so /profile/<username> could show the old bio), and the
  // layout, whose menus show the avatar.
  revalidatePath("/profile");
  if (result.profile.username) revalidatePath(`/profile/${result.profile.username}`);
  revalidatePath("/", "layout");
  return { success: true, profile: result.profile };
}

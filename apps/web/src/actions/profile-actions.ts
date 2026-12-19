"use server";

import { revalidatePath } from "next/cache";
import { actionWriter } from "@/lib/server/action-auth";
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
  /** Ostracon+. Empty for none. */
  profileColour?: string;
}): Promise<ActionResult> {
  const caller = await actionWriter();
  if ("error" in caller) return { success: false, error: caller.error };
  const { ctx } = caller;

  const result = await editProfile(ctx, {
    displayName: data.displayName,
    bio: data.bio,
    avatarUrl: data.avatar_url,
    coverUrl: data.cover_url,
    profileColour: data.profileColour,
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

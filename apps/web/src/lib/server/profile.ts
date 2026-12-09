import {
  isValidUsername,
  getUsernameError,
  isReservedUsername,
  stripHtml,
  calculateAge,
} from "@/utils/validation";
import { MIN_AGE } from "@ostracon/shared/age";
import { PRIVACY_VERSION, TERMS_VERSION } from "@ostracon/shared/legal";
import { checkDisplayName } from "@ostracon/shared/display-name";
import { saveDisplayName } from "@/lib/server/display-name";
// Usernames match whatever the case: "Nora" and "nora" are one name.
import { likeExactly } from "@ostracon/shared/usernames";
import { isOwnProfileImageUpload } from "@ostracon/shared/message-rules";
import { moderateImage } from "@/utils/sightengine";
import { logImageModeration } from "@/utils/image-moderation-log";
import { failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";

/**
 * Profile setup and edits, shared by the web's server actions
 * (src/app/(standalone)/profile/setup/actions.ts,
 * src/actions/profile-actions.ts) and the JSON routes (POST
 * /api/profile/setup, PATCH /api/profile). Callers check who is asking and
 * the rate limit. Writes go through the user's client (RLS), except the
 * display name, which only the server writes, after the text moderation
 * check (migration 011). Server only.
 */

export const MAX_BIO_LENGTH = 500;

export type ProfileSetupInput = {
  username: unknown;
  /** Optional, at most 40 characters (migration 011). */
  displayName?: unknown;
  /** YYYY-MM-DD. */
  dateOfBirth: unknown;
  bio?: unknown;
  /** The combined tick: "I'm 21 or older, and I accept the Terms and Privacy Policy". */
  acceptedTerms: unknown;
};

export type ProfileSummary = {
  id: string;
  username: string;
  displayName: string | null;
  bio: string | null;
};

type SetupFailure = WriteFailure & { underAge?: boolean; code?: string };

export async function setUpProfile(
  ctx: WriteContext,
  input: ProfileSetupInput,
): Promise<{ success: true; profile: ProfileSummary } | SetupFailure> {
  const { supabase, userId } = ctx;

  if (input.acceptedTerms !== true) {
    return failure(
      "Please confirm you're 21 or older and accept the Terms of Service and Privacy Policy.",
      400,
    );
  }

  const username = typeof input.username === "string" ? input.username : "";
  const usernameError = getUsernameError(username);
  if (usernameError) return failure(usernameError, 400);
  if (!isValidUsername(username)) return failure("Invalid username format", 400);
  if (isReservedUsername(username)) return { ...failure("This username is reserved", 400), code: "reserved" };

  const { data: existingUser } = await supabase
    .from("profiles")
    .select("id")
    .ilike("username", likeExactly(username))
    .neq("id", userId)
    .limit(1)
    .maybeSingle();
  if (existingUser) return { ...failure("This username is already taken", 409), code: "taken" };

  const displayName = checkDisplayName(input.displayName);
  if (!displayName.ok) return failure(displayName.error, 400);

  // Validate date of birth (YYYY-MM-DD from the date field)
  const dob = typeof input.dateOfBirth === "string" ? input.dateOfBirth : "";
  const birthDate = /^\d{4}-\d{2}-\d{2}$/.test(dob) ? new Date(dob) : new Date(NaN);
  if (isNaN(birthDate.getTime()) || birthDate > new Date() || birthDate.getFullYear() < 1900) {
    return failure("Please enter your date of birth.", 400);
  }
  if (calculateAge(birthDate) < MIN_AGE) {
    return { ...failure(`Ostracon is for people ${MIN_AGE} and over.`, 403), underAge: true, code: "age_restricted" };
  }

  let sanitisedBio: string | null = null;
  if (input.bio !== undefined && input.bio !== null && input.bio !== "") {
    if (typeof input.bio !== "string") return failure("Bio must be text", 400);
    if (input.bio.length > MAX_BIO_LENGTH) {
      return failure(`Bio must be ${MAX_BIO_LENGTH} characters or less`, 400);
    }
    sanitisedBio = stripHtml(input.bio).trim() || null;
  }

  const { error } = await supabase.from("profiles").upsert({ id: userId, username, bio: sanitisedBio });
  if (error) {
    console.error("Profile update error:", error);
    if ((error as { code?: string }).code === "23505") {
      return { ...failure("This username is already taken", 409), code: "taken" };
    }
    return failure("Failed to update profile", 500);
  }

  // The display name is written by the server after the text moderation
  // check (users can't write it directly).
  if (displayName.value) {
    const saved = await saveDisplayName(userId, displayName.value);
    if (!saved.success) return failure(saved.error, 400);
  }

  // Record which Terms and Privacy Policy they accepted, and when
  // (migration 004; the database stamps the time).
  const { error: termsError } = await supabase.rpc("accept_terms", {
    p_terms_version: TERMS_VERSION,
    p_privacy_version: PRIVACY_VERSION,
  });
  if (termsError) {
    console.error("Terms acceptance error:", termsError);
    return failure("Failed to record your acceptance of the Terms", 500);
  }

  // Date of birth is private: stored in profile_private (owner-only).
  // The database refuses changes once it is set, and anyone under MIN_AGE.
  const { error: dobError } = await supabase.from("profile_private").upsert({
    user_id: userId,
    date_of_birth: dob,
  });
  if (dobError) {
    console.error("Date of birth update error:", dobError);
    return failure("Failed to save date of birth", 500);
  }

  return {
    success: true,
    profile: { id: userId, username, displayName: displayName.value, bio: sanitisedBio },
  };
}

export type ProfileEditInput = {
  /** Empty or null clears it. Checked with the text moderation (migration 011). */
  displayName?: unknown;
  bio?: unknown;
  /** One of your own uploads through /api/upload (avatars), or null/"" to clear. */
  avatarUrl?: unknown;
  /** One of your own uploads through /api/upload (covers), or null/"" to clear. */
  coverUrl?: unknown;
};

/**
 * An avatar or cover: your own profile image upload, or empty to clear. The
 * one already on the profile counts as unchanged (the web form sends both
 * every time, and older avatars may be hosted elsewhere).
 */
async function checkedImage(
  ctx: WriteContext,
  raw: unknown,
  label: "Avatar" | "Cover",
  current: string | null,
): Promise<{ ok: true; value: string | null } | { ok: false; failure: WriteFailure }> {
  if (raw === null || raw === "") return { ok: true, value: null };
  if (typeof raw !== "string") return { ok: false, failure: failure(`${label} must be a URL`, 400) };
  if (current && raw === current) return { ok: true, value: raw };
  const r2 = process.env.NEXT_PUBLIC_R2_PUBLIC_URL || "";
  if (!isOwnProfileImageUpload(raw, r2, ctx.userId)) {
    return { ok: false, failure: failure(`${label} must be an image you uploaded`, 400) };
  }
  const mod = await moderateImage(raw);
  if (mod.blocked) {
    return { ok: false, failure: failure("Image rejected: " + mod.reasons.join(", "), 422) };
  }
  if (mod.flagged) {
    // Log to moderation queue (service role) but still allow
    await logImageModeration({
      image_url: raw,
      uploaded_by: ctx.userId,
      reason: `${label}: ${mod.reasons.join(", ")}`,
      risk_level: mod.riskLevel,
      sightengine_data: mod.rawData,
      status: "pending",
    });
  }
  return { ok: true, value: raw };
}

export async function editProfile(
  ctx: WriteContext,
  input: ProfileEditInput,
): Promise<{ success: true; updated: string[] } | WriteFailure> {
  const updateData: Record<string, string | null> = {};

  if (input.bio !== undefined) {
    if (input.bio !== null && typeof input.bio !== "string") return failure("Bio must be text", 400);
    const bio = input.bio ?? "";
    if (bio.length > MAX_BIO_LENGTH) return failure(`Bio must be ${MAX_BIO_LENGTH} characters or less`, 400);
    updateData.bio = stripHtml(bio).trim() || null;
  }

  type CurrentImages = { avatar_url?: string | null; cover_url?: string | null };
  let current: CurrentImages | null = null;
  if (input.avatarUrl !== undefined || input.coverUrl !== undefined) {
    const { data } = await ctx.supabase
      .from("profiles")
      .select("avatar_url, cover_url")
      .eq("id", ctx.userId)
      .maybeSingle();
    current = data as CurrentImages | null;
  }

  if (input.avatarUrl !== undefined) {
    const checked = await checkedImage(ctx, input.avatarUrl, "Avatar", current?.avatar_url ?? null);
    if (!checked.ok) return checked.failure;
    updateData.avatar_url = checked.value;
  }

  if (input.coverUrl !== undefined) {
    const checked = await checkedImage(ctx, input.coverUrl, "Cover", current?.cover_url ?? null);
    if (!checked.ok) return checked.failure;
    updateData.cover_url = checked.value;
  }

  if (Object.keys(updateData).length === 0 && input.displayName === undefined) {
    return failure("No fields to update", 400);
  }

  const updated: string[] = [];

  // Display name first: written with the service role after moderation.
  if (input.displayName !== undefined) {
    const saved = await saveDisplayName(ctx.userId, input.displayName);
    if (!saved.success) return failure(saved.error, 400);
    updated.push("displayName");
  }

  if (Object.keys(updateData).length > 0) {
    const { error } = await ctx.supabase.from("profiles").update(updateData).eq("id", ctx.userId);
    if (error) {
      console.error("Error updating profile:", error);
      return failure("Failed to update profile", 500);
    }
    if ("bio" in updateData) updated.push("bio");
    if ("avatar_url" in updateData) updated.push("avatarUrl");
    if ("cover_url" in updateData) updated.push("coverUrl");
  }

  return { success: true, updated };
}

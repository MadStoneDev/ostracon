"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import {
  isValidUsername,
  getUsernameError,
  isReservedUsername,
  stripHtml,
  calculateAge,
} from "@/utils/validation";
import { MIN_AGE } from "@/utils/age";
import { PRIVACY_VERSION, TERMS_VERSION } from "@/lib/legal";
import { checkDisplayName } from "@/lib/display-name";
import { saveDisplayName } from "@/lib/server/display-name";

const MAX_BIO_LENGTH = 500;

export async function updateProfileSetup(formData: {
  username: string;
  /** Optional, at most 40 characters (migration 011). */
  displayName?: string;
  dateOfBirth: string;
  bio?: string;
  acceptedTerms: boolean;
}) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        error: "Not authenticated",
        success: false,
      };
    }

    if (formData.acceptedTerms !== true) {
      return {
        error: "Please accept the Terms of Service and Privacy Policy",
        success: false,
      };
    }

    // Validate username format
    const usernameError = getUsernameError(formData.username);
    if (usernameError) {
      return { error: usernameError, success: false };
    }

    if (!isValidUsername(formData.username)) {
      return { error: "Invalid username format", success: false };
    }

    // Check reserved names
    if (isReservedUsername(formData.username)) {
      return { error: "This username is reserved", success: false };
    }

    // Check username uniqueness
    const { data: existingUser } = await supabase
      .from("profiles")
      .select("id")
      .eq("username", formData.username)
      .neq("id", user.id)
      .single();

    if (existingUser) {
      return { error: "This username is already taken", success: false };
    }

    const displayName = checkDisplayName(formData.displayName);
    if (!displayName.ok) return { error: displayName.error, success: false };

    // Validate date of birth
    const birthDate = new Date(formData.dateOfBirth);
    if (isNaN(birthDate.getTime())) {
      return { error: "Invalid date of birth", success: false };
    }

    const age = calculateAge(birthDate);

    if (age < MIN_AGE) {
      return {
        error: `You must be at least ${MIN_AGE} years old to use this platform`,
        success: false,
      };
    }

    // Validate and sanitise bio
    let sanitisedBio: string | null = null;
    if (formData.bio) {
      if (formData.bio.length > MAX_BIO_LENGTH) {
        return {
          error: `Bio must be ${MAX_BIO_LENGTH} characters or less`,
          success: false,
        };
      }
      sanitisedBio = stripHtml(formData.bio).trim() || null;
    }

    // Update user record
    const { error } = await supabase.from("profiles").upsert({
      id: user.id,
      username: formData.username,
      bio: sanitisedBio,
    });

    if (error) {
      console.error("Profile update error:", error);
      return {
        error: "Failed to update profile",
        success: false,
      };
    }

    // The display name is written by the server after the text moderation
    // check (users can't write it directly).
    if (displayName.value) {
      const saved = await saveDisplayName(user.id, displayName.value);
      if (!saved.success) return { error: saved.error, success: false };
    }

    // Record which Terms and Privacy Policy they accepted, and when
    // (migration 004; the database stamps the time).
    const { error: termsError } = await supabase.rpc("accept_terms", {
      p_terms_version: TERMS_VERSION,
      p_privacy_version: PRIVACY_VERSION,
    });

    if (termsError) {
      console.error("Terms acceptance error:", termsError);
      return {
        error: "Failed to record your acceptance of the Terms",
        success: false,
      };
    }

    // Date of birth is private: stored in profile_private (owner-only).
    // The database refuses changes once it is set, and anyone under MIN_AGE.
    const { error: dobError } = await supabase.from("profile_private").upsert({
      user_id: user.id,
      date_of_birth: formData.dateOfBirth,
    });

    if (dobError) {
      console.error("Date of birth update error:", dobError);
      return {
        error: "Failed to save date of birth",
        success: false,
      };
    }

    redirect("/explore");
  } catch (error) {
    // Next.js redirect throws a special error — rethrow it
    if (error instanceof Error && error.message.includes("NEXT_REDIRECT")) {
      throw error;
    }
    console.error("Unexpected profile setup error:", error);
    return {
      error: "An unexpected error occurred",
      success: false,
    };
  }
}

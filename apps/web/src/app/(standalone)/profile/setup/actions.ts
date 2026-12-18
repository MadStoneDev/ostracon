"use server";

import { redirect } from "next/navigation";
import { writeRateLimiter } from "@/utils/rate-limit";
import { actionWriter } from "@/lib/server/action-auth";
import { setUpProfile } from "@/lib/server/profile";

/**
 * Profile setup (src/lib/server/profile.ts; POST /api/profile/setup runs
 * the same code for the apps).
 */
export async function updateProfileSetup(formData: {
  username: string;
  /** Optional, at most 40 characters (migration 011). */
  displayName?: string;
  dateOfBirth: string;
  bio?: string;
  /** The combined tick: "I'm 21 or older, and I accept the Terms and Privacy Policy". */
  acceptedTerms: boolean;
}): Promise<{ success: false; error: string; underAge?: boolean }> {
  let done = false;
  try {
    const caller = await actionWriter(writeRateLimiter, { allowNoProfile: true });
    if ("error" in caller) return { error: caller.error, success: false };

    const result = await setUpProfile(caller.ctx, formData);
    if (!result.success) {
      return { error: result.error, success: false, ...(result.underAge ? { underAge: true } : {}) };
    }
    done = true;
  } catch (error) {
    console.error("Unexpected profile setup error:", error);
    return { error: "An unexpected error occurred", success: false };
  }
  // First run (Welcome.dc.html): a few communities and people, once.
  if (done) redirect("/welcome");
  return { error: "An unexpected error occurred", success: false };
}

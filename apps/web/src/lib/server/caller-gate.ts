import { createAdminClient } from "@/utils/supabase/admin";
import { PRIVACY_VERSION, TERMS_VERSION } from "@ostracon/shared/legal";
import { assuranceDenial, termsDenial, type ApiAccessDenial } from "@/lib/api-access";
import type { WriteContext } from "@/lib/server/write-auth";

/**
 * The checks every signed-in API route makes, whichever helper it uses
 * (apiAuth() or apiCaller()): two-factor (an aal2 session when the account
 * has a verified factor) and the current Terms. Server only.
 */

export type CallerGateOptions = {
  /** Signing out (removing a push token): an aal1 session may still do it. */
  allowLowAssurance?: boolean;
  /** Open before the current Terms are accepted (data rights, sign-out, accepting them). */
  allowTermsPending?: boolean;
};

/** Whether the user has accepted the current versions; null if the lookup failed. */
export async function acceptedCurrentTerms(userId: string): Promise<boolean | null> {
  const { data, error } = await createAdminClient()
    .from("terms_acceptances")
    .select("accepted_at")
    .eq("user_id", userId)
    .eq("terms_version", TERMS_VERSION)
    .eq("privacy_version", PRIVACY_VERSION)
    .limit(1)
    .maybeSingle();
  if (error) {
    console.error("[api] terms acceptance check failed:", error.message);
    return null;
  }
  return Boolean(data);
}

/** Two-factor first (no database call); null: carry on. */
export function callerAssuranceDenial(ctx: WriteContext, options: CallerGateOptions = {}): ApiAccessDenial | null {
  return assuranceDenial(ctx.aal ?? null, ctx.mfaEnrolled === true, options);
}

/**
 * Terms, for an account with a set-up profile (`hasProfile`): profile setup
 * records the acceptance itself, so there is nothing to ask before that.
 */
export function callerTermsDenial(
  accepted: boolean | null,
  hasProfile: boolean,
  options: CallerGateOptions = {},
): ApiAccessDenial | null {
  if (!hasProfile) return null;
  return termsDenial(accepted, { terms: TERMS_VERSION, privacy: PRIVACY_VERSION }, options);
}

/**
 * Who may use the JSON API, whether they come with the web's session cookie
 * or a native app's Bearer token: the same rules the web's proxy
 * (src/proxy.ts) applies to pages. Import-free for `node --test`; the server
 * side is src/lib/server/api-auth.ts.
 *
 * - Suspended (until the suspension ends), banned and deactivated accounts
 *   are refused, except on routes that must stay open to them
 *   (`allowRestricted`: exporting or deleting their data, removing a push
 *   token when signing out).
 * - The profile must be set up (username and date of birth), except on
 *   profile setup itself (`allowIncomplete`).
 * - Anyone under MIN_AGE (21) is refused, like /age-restricted on the web.
 */

/** Same as MIN_AGE in src/utils/age.ts (a test keeps them equal). */
export const API_MIN_AGE = 21;

export type ApiAccessProfile = {
  username: string | null;
  account_status: string | null;
  suspended_until: string | null;
};

export type ApiAccessOptions = {
  /** Profile setup: no profile, username or date of birth yet is fine. */
  allowIncomplete?: boolean;
  /** Data rights and sign-out: suspended, banned, deactivated and under-age accounts may still call it. */
  allowRestricted?: boolean;
};

export type ApiAccessCode =
  | "suspended"
  | "banned"
  | "deactivated"
  | "setup_required"
  | "age_restricted"
  | "mfa_required"
  | "terms_required";

export type ApiAccessDenial = {
  status: 403;
  code: ApiAccessCode;
  error: string;
  /** For a timed suspension: when it ends. */
  suspendedUntil?: string;
  /** terms_required: the versions to accept, and the route that accepts them. */
  termsVersion?: string;
  privacyVersion?: string;
  acceptAt?: string;
};

/** Whole years between a YYYY-MM-DD date of birth and `now`, or null. */
export function ageOn(dateOfBirth: string | null | undefined, now: Date = new Date()): number | null {
  if (!dateOfBirth) return null;
  const birth = new Date(dateOfBirth);
  if (Number.isNaN(birth.getTime())) return null;
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age -= 1;
  return age;
}

function suspensionOver(until: string | null, now: Date): boolean {
  if (!until) return false;
  const end = new Date(until);
  return !Number.isNaN(end.getTime()) && end <= now;
}

/** null: carry on. Otherwise the 403 to send. */
export function apiAccessDenial(
  profile: ApiAccessProfile | null,
  dateOfBirth: string | null,
  options: ApiAccessOptions = {},
  now: Date = new Date(),
): ApiAccessDenial | null {
  if (!options.allowRestricted && profile) {
    const status = profile.account_status ?? "active";
    if (status === "deactivated") {
      return { status: 403, code: "deactivated", error: "Your account is deactivated." };
    }
    if (status === "banned") {
      return { status: 403, code: "banned", error: "Your account is banned." };
    }
    if (status === "suspended" && !suspensionOver(profile.suspended_until, now)) {
      return {
        status: 403,
        code: "suspended",
        error: "Your account is suspended.",
        ...(profile.suspended_until ? { suspendedUntil: profile.suspended_until } : {}),
      };
    }
  }

  if (!options.allowIncomplete && (!profile || !profile.username || !dateOfBirth)) {
    return { status: 403, code: "setup_required", error: "Finish setting up your profile first." };
  }

  if (!options.allowRestricted && dateOfBirth) {
    const age = ageOn(dateOfBirth, now);
    if (age === null || age < API_MIN_AGE) {
      return { status: 403, code: "age_restricted", error: `Ostracon is for people ${API_MIN_AGE} and over.` };
    }
  }

  return null;
}

/**
 * The `aal` claim of a Supabase access token ("aal1", "aal2"), or null. The
 * token must already have been checked (getUser); this only reads it.
 */
export function tokenAal(accessToken: string | null | undefined): string | null {
  if (typeof accessToken !== "string") return null;
  const parts = accessToken.split(".");
  if (parts.length !== 3) return null;
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4))) as { aal?: unknown };
    return typeof payload.aal === "string" ? payload.aal : null;
  } catch {
    return null;
  }
}

/** Whether the account has a verified second factor (Supabase `user.factors`). */
export function hasVerifiedFactor(factors: unknown): boolean {
  return Array.isArray(factors) && factors.some((f) => (f as { status?: unknown } | null)?.status === "verified");
}

/**
 * Two-factor: an account with a verified factor must use an aal2 session,
 * as the web's proxy sends aal1 sessions to /auth/mfa-verify. null: carry on.
 */
export function assuranceDenial(
  aal: string | null,
  mfaEnrolled: boolean,
  options: { allowLowAssurance?: boolean } = {},
): ApiAccessDenial | null {
  if (!mfaEnrolled || aal === "aal2" || options.allowLowAssurance) return null;
  return {
    status: 403,
    code: "mfa_required",
    error: "Two-factor authentication is on for this account. Enter your authenticator code to continue.",
  };
}

/** Where the native apps accept the current Terms (docs/api.md). */
export const TERMS_ACCEPT_PATH = "/api/account/terms";

/**
 * The current Terms of Service and Privacy Policy must be accepted, as the
 * web's proxy sends people to /accept-terms. `accepted` null means the check
 * itself failed: let it through (logged by the caller), like the proxy, so a
 * database problem can't lock everyone out. null: carry on.
 */
export function termsDenial(
  accepted: boolean | null,
  versions: { terms: string; privacy: string },
  options: { allowTermsPending?: boolean } = {},
): ApiAccessDenial | null {
  if (accepted !== false || options.allowTermsPending) return null;
  return {
    status: 403,
    code: "terms_required",
    error: "Please accept the updated Terms of Service and Privacy Policy to continue.",
    termsVersion: versions.terms,
    privacyVersion: versions.privacy,
    acceptAt: TERMS_ACCEPT_PATH,
  };
}

/**
 * Whether a request comes from the native apps: `X-Ostracon-Client: ios` or
 * `android`, or `client: "app"` in the query or body. Anything else is the
 * web.
 */
export function isAppRequest(header: string | null | undefined, marker?: unknown): boolean {
  const h = (header ?? "").trim().toLowerCase();
  return h === "ios" || h === "android" || marker === "app";
}

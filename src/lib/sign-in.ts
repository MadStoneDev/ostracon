/**
 * Sign-in wording and code entry (SignIn). Import-free for `node --test`.
 */

export const CODE_LENGTH = 6;

/**
 * How long a code (and the email's link) works, in words: the page and the
 * email both say it. Match the project's Auth "Email OTP expiration" (3600s).
 */
export const CODE_EXPIRY_WORDS = "1 hour";

/** Seconds before "Resend code" works again. */
export const RESEND_COOLDOWN_SECONDS = 30;

/** Digits only, at most six: what a typed or pasted code becomes. */
export function cleanCode(input: string): string {
  return input.replace(/\D/g, "").slice(0, CODE_LENGTH);
}

/** Messages for /auth?error=… (from the email link routes). */
const ERRORS: Record<string, string> = {
  invalid_or_expired_link:
    "That sign-in link has expired or was already used. Enter your email for a new code.",
  missing_token: "That sign-in link is incomplete. Enter your email for a new code.",
  auth_failed: "We couldn't sign you in. Please try again.",
  too_many_accounts:
    "You're signed in to 5 accounts on this browser, the most there can be. Sign out of one to add another.",
};

export function signInErrorMessage(code: string | string[] | undefined): string | null {
  const key = Array.isArray(code) ? code[0] : code;
  if (!key) return null;
  return ERRORS[key] ?? ERRORS.auth_failed;
}

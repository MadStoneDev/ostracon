/**
 * Sign-in wording and code entry (SignIn), for `node --test`.
 */

// The code's length, expiry words, resend wait and clean-up are shared with
// the app (packages/shared/src/account-copy.ts).
export { CODE_LENGTH, CODE_EXPIRY_WORDS, RESEND_COOLDOWN_SECONDS, cleanCode } from "@ostracon/shared/account-copy";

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

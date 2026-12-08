/**
 * The App Review sign-in (WEB-CHANGES #16): Apple's and Google's reviewers
 * can't read the review account's inbox, so one email address may sign in
 * with a fixed code. REVIEW_ACCOUNT_EMAIL and REVIEW_ACCOUNT_CODE (6 digits)
 * turn it on; with either unset (or the code not 6 digits) it is off
 * entirely and the address signs in like any other. Unset them after
 * review. Import-free for `node --test`; used by POST /api/auth/otp.
 */
export type ReviewSignIn = { email: string; code: string };

export function reviewSignInConfig(
  email: string | null | undefined = process.env.REVIEW_ACCOUNT_EMAIL,
  code: string | null | undefined = process.env.REVIEW_ACCOUNT_CODE,
): ReviewSignIn | null {
  const e = (email ?? "").trim().toLowerCase();
  const c = (code ?? "").trim();
  if (!e || !c) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) {
    console.warn("[review-sign-in] REVIEW_ACCOUNT_EMAIL isn't an email address: the review sign-in is off");
    return null;
  }
  if (!/^\d{6}$/.test(c)) {
    console.warn("[review-sign-in] REVIEW_ACCOUNT_CODE must be 6 digits: the review sign-in is off");
    return null;
  }
  return { email: e, code: c };
}

/** Is this (cleaned) address the review account? */
export function isReviewEmail(config: ReviewSignIn | null, email: string): boolean {
  return !!config && email === config.email;
}

/** Compares codes in constant time (no early exit on the first difference). */
export function sameCode(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

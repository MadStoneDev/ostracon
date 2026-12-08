"use server";

import { headers } from "next/headers";

import { authRateLimiter } from "@/utils/rate-limit";
import { clientIpFrom, verifyTurnstile } from "@/utils/turnstile";
import { completeSignIn } from "@/lib/server/accounts";
import { cleanEmail, hasProfile, sendSignInCode, verifySignInCode } from "@/lib/server/sign-in";
import { MAX_ACCOUNTS } from "@/lib/accounts/vault";

type RequestResult = { success: true; error: null } | { success: false; error: string };
type VerifyResult = { success: true; redirectTo: string } | { success: false; error: string };

/**
 * Email a 6-digit code and, in the same email, a sign-in link (SignIn).
 * See src/lib/server/sign-in.ts; POST /api/auth/otp runs the same code.
 * Turnstile is required in production.
 */
export async function requestOTP(formData: { email: string; turnstileToken?: string }): Promise<RequestResult> {
  try {
    const turnstile = await verifyTurnstile(formData?.turnstileToken, clientIpFrom(await headers()));
    if (!turnstile.ok) return { error: turnstile.error, success: false };

    const email = cleanEmail(formData?.email);
    if (!email) return { error: "Please enter a valid email address.", success: false };

    const { success: rateLimit } = await authRateLimiter.limit(email);
    if (!rateLimit) {
      return { error: "Too many attempts. Please wait a few minutes and try again.", success: false };
    }

    const sent = await sendSignInCode(email);
    return sent.ok ? { error: null, success: true } : { error: sent.error, success: false };
  } catch (error) {
    console.error("Unexpected error in requestOTP:", error);
    return { error: "We couldn't send your code. Please try again.", success: false };
  }
}

/**
 * Check the 6-digit code. Whoever is signed in on this browser stays signed
 * in (multiple accounts, up to MAX_ACCOUNTS); the new account becomes the
 * active one. The client then loads `redirectTo` from scratch.
 */
export async function verifyOTP(formData: { email: string; otp: string }): Promise<VerifyResult> {
  try {
    const email = cleanEmail(formData?.email);
    const otp = typeof formData?.otp === "string" ? formData.otp.trim() : "";
    if (!email) return { error: "Please enter a valid email address.", success: false };
    if (!/^\d{6}$/.test(otp)) return { error: "Enter the 6-digit code from the email.", success: false };

    const { success: rateLimit } = await authRateLimiter.limit(email);
    if (!rateLimit) {
      return { error: "Too many attempts. Please wait a few minutes and try again.", success: false };
    }

    const session = await verifySignInCode(email, otp);
    if (!session) {
      return { error: "That code didn't work. Check it, or send a new one.", success: false };
    }

    const activated = await completeSignIn(session);
    if (!activated.ok) {
      return {
        error:
          activated.reason === "too_many"
            ? `You're signed in to ${MAX_ACCOUNTS} accounts on this browser, the most there can be. Sign out of one to add another.`
            : "We couldn't sign you in. Please try again.",
        success: false,
      };
    }

    return { success: true, redirectTo: (await hasProfile(session.user.id)) ? "/explore" : "/profile/setup" };
  } catch (error) {
    console.error("Unexpected error in verifyOTP:", error);
    return { error: "Something went wrong. Please try again.", success: false };
  }
}

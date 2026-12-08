"use server";

import { headers } from "next/headers";

import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { authRateLimiter } from "@/utils/rate-limit";
import { sendMagicLinkEmail } from "@/lib/email";
import { clientIpFrom, verifyTurnstile } from "@/utils/turnstile";
import { completeSignIn, statelessAuthClient } from "@/lib/server/accounts";
import { MAX_ACCOUNTS } from "@/lib/accounts/vault";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type RequestResult = { success: true; error: null } | { success: false; error: string };
type VerifyResult = { success: true; redirectTo: string } | { success: false; error: string };

function siteUrl(): string {
  return process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3080";
}

/**
 * Rewrite a Supabase-generated action_link to point to our app domain.
 * Supabase generates links like: https://supabase.example.com/auth/v1/verify?token=...&redirect_to=...
 * We rewrite to: https://ostracon.app/auth/confirm?token_hash=...&type=magiclink
 * Our /auth/confirm route then exchanges the token with Supabase.
 */
function rewriteMagicLink(supabaseLink: string, site: string): string {
  try {
    const url = new URL(supabaseLink);
    const token = url.searchParams.get("token");
    const type = url.searchParams.get("type") || "magiclink";
    if (token) {
      return `${site}/auth/confirm?token_hash=${encodeURIComponent(token)}&type=${type}`;
    }
  } catch {
    // If URL parsing fails, fall through
  }
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  return supabaseLink.replace(supabaseUrl, site);
}

function isUserNotFound(message: string): boolean {
  return (
    message.includes("User not found") ||
    message.includes("user_not_found") ||
    message.includes("Unable to find user")
  );
}

/**
 * Email a 6-digit code and, in the same email, a sign-in link (SignIn).
 * The Supabase Admin API makes both (generateLink); Resend sends them. A new
 * email address gets an account first. Turnstile is required in production.
 */
export async function requestOTP(formData: { email: string; turnstileToken?: string }): Promise<RequestResult> {
  try {
    const turnstile = await verifyTurnstile(formData?.turnstileToken, clientIpFrom(await headers()));
    if (!turnstile.ok) return { error: turnstile.error, success: false };

    const email = typeof formData?.email === "string" ? formData.email.trim().toLowerCase() : "";
    if (!EMAIL_RE.test(email) || email.length > 320) {
      return { error: "Please enter a valid email address.", success: false };
    }

    const { success: rateLimit } = await authRateLimiter.limit(email);
    if (!rateLimit) {
      return { error: "Too many attempts. Please wait a few minutes and try again.", success: false };
    }

    const admin = createAdminClient();
    const site = siteUrl();
    const generate = () =>
      admin.auth.admin.generateLink({
        type: "magiclink",
        email,
        options: { redirectTo: `${site}/auth/callback` },
      });

    let { data, error } = await generate();
    if (error && isUserNotFound(error.message)) {
      const { error: createError } = await admin.auth.admin.createUser({ email, email_confirm: true });
      if (createError) {
        console.error("Error creating user:", createError);
        return { error: "We couldn't create your account. Please try again.", success: false };
      }
      ({ data, error } = await generate());
    }

    if (error || !data?.properties?.action_link) {
      console.error("Error generating sign-in link:", error);
      return { error: "We couldn't send your code. Please try again.", success: false };
    }

    const link = rewriteMagicLink(data.properties.action_link, site);
    const emailResult = await sendMagicLinkEmail(email, link, data.properties.email_otp);
    if (emailResult.error) {
      console.error("Error sending email:", emailResult.error);
      return { error: "We couldn't send the email. Please try again.", success: false };
    }

    return { error: null, success: true };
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
    const email = typeof formData?.email === "string" ? formData.email.trim().toLowerCase() : "";
    const otp = typeof formData?.otp === "string" ? formData.otp.trim() : "";
    if (!EMAIL_RE.test(email)) return { error: "Please enter a valid email address.", success: false };
    if (!/^\d{6}$/.test(otp)) return { error: "Enter the 6-digit code from the email.", success: false };

    const { success: rateLimit } = await authRateLimiter.limit(email);
    if (!rateLimit) {
      return { error: "Too many attempts. Please wait a few minutes and try again.", success: false };
    }

    // Verify without touching cookies, so a wrong code can't disturb the
    // account that's signed in now.
    const { data, error } = await statelessAuthClient().auth.verifyOtp({ email, token: otp, type: "email" });
    if (error || !data.session || !data.user) {
      return { error: "That code didn't work. Check it, or send a new one.", success: false };
    }

    const activated = await completeSignIn(data.session);
    if (!activated.ok) {
      return {
        error:
          activated.reason === "too_many"
            ? `You're signed in to ${MAX_ACCOUNTS} accounts on this browser, the most there can be. Sign out of one to add another.`
            : "We couldn't sign you in. Please try again.",
        success: false,
      };
    }

    const supabase = await createClient();
    const { data: profile } = await supabase
      .from("profiles")
      .select("username")
      .eq("id", data.user.id)
      .maybeSingle();

    return { success: true, redirectTo: profile?.username ? "/explore" : "/profile/setup" };
  } catch (error) {
    console.error("Unexpected error in verifyOTP:", error);
    return { error: "Something went wrong. Please try again.", success: false };
  }
}

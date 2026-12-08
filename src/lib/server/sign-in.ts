import type { Session } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/supabase/admin";
import { sendMagicLinkEmail } from "@/lib/email";
import { statelessAuthClient } from "@/lib/server/accounts";

/**
 * Email sign-in codes, shared by the web's server actions
 * (src/app/(auth)/auth/actions.ts) and POST /api/auth/otp. Callers check
 * Turnstile or the app's limits and the rate limits first. Server only.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Trimmed and lower-cased, or null when it isn't an email address. */
export function cleanEmail(raw: unknown): string | null {
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return EMAIL_RE.test(email) && email.length <= 320 ? email : null;
}

export function siteUrl(): string {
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
 * Email a 6-digit code and, in the same email, a sign-in link. The Supabase
 * Admin API makes both (generateLink); Resend sends them. A new email address
 * gets an account first.
 */
export async function sendSignInCode(
  email: string,
  options: { forApp?: boolean } = {},
): Promise<{ ok: true } | { ok: false; error: string }> {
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
      return { ok: false, error: "We couldn't create your account. Please try again." };
    }
    ({ data, error } = await generate());
  }

  if (error || !data?.properties?.action_link) {
    console.error("Error generating sign-in link:", error);
    return { ok: false, error: "We couldn't send your code. Please try again." };
  }

  const link = rewriteMagicLink(data.properties.action_link, site);
  const emailResult = await sendMagicLinkEmail(email, link, data.properties.email_otp, options);
  if (emailResult.error) {
    console.error("Error sending email:", emailResult.error);
    return { ok: false, error: "We couldn't send the email. Please try again." };
  }
  return { ok: true };
}

/**
 * Check a code without touching cookies, so a wrong code can't disturb an
 * account that's signed in now. The session is the caller's to keep.
 */
export async function verifySignInCode(email: string, code: string): Promise<Session | null> {
  const { data, error } = await statelessAuthClient().auth.verifyOtp({ email, token: code, type: "email" });
  if (error || !data.session || !data.user) return null;
  return data.session;
}

/**
 * The App Review sign-in (src/lib/review-sign-in.ts): a session for the
 * review account without an email. The route checks the code and limits
 * first. Every use is written to moderation_audit_log.
 */
export async function reviewSignIn(
  email: string,
  details: { client: "web" | "app"; ip: string | null },
): Promise<Session | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const otp = data?.properties?.email_otp;
  if (error || !otp) {
    console.error("[review-sign-in] the review account couldn't be signed in:", error?.message ?? "no code");
    return null;
  }
  const session = await verifySignInCode(email, otp);
  if (!session) return null;
  const { error: auditError } = await admin.from("moderation_audit_log").insert({
    actor_id: session.user.id,
    action: "auth.review_sign_in",
    target_type: "user",
    target_id: session.user.id,
    reason: "App Review sign-in (REVIEW_ACCOUNT_EMAIL)",
    metadata: { client: details.client, ip: details.ip },
  });
  if (auditError) console.error("[review-sign-in] audit log failed:", auditError.message);
  console.warn(`[review-sign-in] used (${details.client})`);
  return session;
}

/** Whether the account has a username yet (otherwise it goes to profile setup). */
export async function hasProfile(userId: string): Promise<boolean> {
  const { data } = await createAdminClient()
    .from("profiles")
    .select("username")
    .eq("id", userId)
    .maybeSingle();
  return !!(data as { username?: string | null } | null)?.username;
}

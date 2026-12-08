import { API_URL, MOCK_MISSING_ENDPOINTS } from "@/config";
import { signInClient } from "./supabase";

/**
 * Email one-time-code sign-in.
 *
 * Requesting the code: the web does this in a server action (requestOTP:
 * Turnstile, rate limit, Supabase admin generateLink, Resend email), which an
 * app can't call. The app calls POST /api/auth/otp, which doesn't exist yet
 * (docs/WEB-CHANGES-NEEDED.md #1). With EXPO_PUBLIC_MOCK_MISSING_ENDPOINTS it
 * falls back to Supabase's own email (signInWithOtp) so the flow can be tried.
 *
 * Checking the code: Supabase verifyOtp, as the web's verifyOTP does.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim());
}

export async function requestCode(email: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const clean = email.trim().toLowerCase();
  if (!isEmail(clean)) return { ok: false, error: "Please enter a valid email address." };
  try {
    const res = await fetch(`${API_URL}/api/auth/otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ email: clean, client: "app" }),
    });
    if (res.ok) return { ok: true };
    if (res.status === 404 && MOCK_MISSING_ENDPOINTS) return mockRequest(clean);
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (res.status === 429) return { ok: false, error: "Too many attempts. Please try again later." };
    return { ok: false, error: body.error ?? "Unable to send your code. Please try again." };
  } catch {
    if (MOCK_MISSING_ENDPOINTS) return mockRequest(clean);
    return { ok: false, error: "Couldn't reach Ostracon. Check your connection and try again." };
  }
}

async function mockRequest(email: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await signInClient().auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function verifyCode(email: string, code: string) {
  const client = signInClient();
  const { data, error } = await client.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: code.trim(),
    type: "email",
  });
  if (error || !data.session) {
    return { ok: false as const, error: "That code didn't work. Check it, or ask for a new one." };
  }
  return { ok: true as const, session: data.session };
}

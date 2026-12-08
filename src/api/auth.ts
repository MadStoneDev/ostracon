import { API_URL } from "@/config";
import { CLIENT_HEADERS } from "./client";

/**
 * Email one-time-code sign-in: POST /api/auth/otp (api.md › Sign-in), the
 * same route to send the code and to check it. The app sends
 * `client: "app"`, so the server applies the app limits instead of
 * Turnstile, records the app session (NSFW in the apps) and lets the App
 * Review account in with its fixed code.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim());
}

type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

async function otp(body: Record<string, string>): Promise<{ status: number; data: Record<string, unknown> } | null> {
  try {
    const res = await fetch(`${API_URL}/api/auth/otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...CLIENT_HEADERS },
      body: JSON.stringify({ ...body, client: "app" }),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, data };
  } catch {
    return null;
  }
}

const OFFLINE = "Couldn't reach Ostracon. Check your connection and try again.";

function errorFor(status: number, data: Record<string, unknown>, fallback: string): string {
  if (status === 429) return "Too many attempts. Please try again later.";
  if (status === 503) return "Sign-in is busy right now. Try again in a moment.";
  if (status === 502) return "We couldn't send the email. Please try again.";
  return typeof data.error === "string" ? data.error : fallback;
}

export async function requestCode(email: string): Promise<Result<object>> {
  const clean = email.trim().toLowerCase();
  if (!isEmail(clean)) return { ok: false, error: "Please enter a valid email address." };
  const r = await otp({ email: clean });
  if (!r) return { ok: false, error: OFFLINE };
  if (r.status === 200) return { ok: true };
  return { ok: false, error: errorFor(r.status, r.data, "Unable to send your code. Please try again.") };
}

/** What the app needs from a new session (api.md: pass it to setSession()). */
export type NewSession = {
  access_token: string;
  refresh_token: string;
  user: { id: string; email: string | null };
};

export async function verifyCode(email: string, code: string): Promise<Result<{ session: NewSession; needsSetup: boolean }>> {
  const r = await otp({ email: email.trim().toLowerCase(), code: code.trim() });
  if (!r) return { ok: false, error: OFFLINE };
  const session = r.data.session as { access_token?: unknown; refresh_token?: unknown } | undefined;
  const user = r.data.user as { id?: unknown; email?: unknown } | undefined;
  if (r.status === 200 && typeof session?.access_token === "string" && typeof session.refresh_token === "string" && typeof user?.id === "string") {
    return {
      ok: true,
      session: { access_token: session.access_token, refresh_token: session.refresh_token, user: { id: user.id, email: typeof user.email === "string" ? user.email : null } },
      needsSetup: r.data.needsSetup === true,
    };
  }
  if (r.status === 400 || r.status === 200) return { ok: false, error: "That code didn't work. Check it, or ask for a new one." };
  return { ok: false, error: errorFor(r.status, r.data, "That code didn't work. Check it, or ask for a new one.") };
}

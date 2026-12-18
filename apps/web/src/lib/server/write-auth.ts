import { createClient as createSupabaseClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { createClient as createCookieClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { writeBlockReason } from "@/lib/write-policy";
import { hasVerifiedFactor, tokenAal } from "@/lib/api-access";

/**
 * Who is writing. Every post, comment and message write goes through the
 * server (migration 006 revoked direct INSERT/UPDATE), so this is the one
 * place that says who the caller is and whether they may write at all.
 *
 * `supabase` is a client acting as the user: reads through it are filtered by
 * RLS (can they see the post? are they in the conversation?). The writes
 * themselves use the service role, after those checks. Server only.
 */
export type WriteContext = {
  userId: string;
  supabase: SupabaseClient;
  /** How the caller signed the request. */
  via?: "bearer" | "cookie";
  email?: string | null;
  /** The session's assurance level ("aal1", "aal2"), from the access token. */
  aal?: string | null;
  /** The account has a verified second factor, so it needs an aal2 session. */
  mfaEnrolled?: boolean;
  /** The auth user, as getUser() returned it (app_metadata, factors). */
  user?: User;
  /** Bearer only: the (checked) access token, e.g. to record an app session. */
  accessToken?: string;
};

export type WriteFailure = {
  success: false;
  error: string;
  /** HTTP status for the JSON API. */
  status: number;
};

export function failure(error: string, status: number): WriteFailure {
  return { success: false, error, status };
}

/** The signed-in user from the session cookie (web and server actions). */
export async function cookieWriteContext(): Promise<WriteContext | null> {
  const supabase = await createCookieClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  // getUser() has just checked this session's access token with the auth
  // server; the token is only read here for its aal claim.
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return {
    userId: user.id,
    supabase: supabase as unknown as SupabaseClient,
    via: "cookie",
    email: user.email ?? null,
    aal: tokenAal(session?.access_token),
    mfaEnrolled: hasVerifiedFactor(user.factors),
    user,
  };
}

/**
 * The caller of an API route: `Authorization: Bearer <access token>` (native
 * apps), or the session cookie (the web app).
 */
export async function requestWriteContext(request: Request): Promise<WriteContext | null> {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return cookieWriteContext();

  const token = match[1].trim();
  const supabase = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
  const {
    data: { user },
  } = await supabase.auth.getUser(token);
  if (!user) return null;
  return {
    userId: user.id,
    supabase,
    via: "bearer",
    email: user.email ?? null,
    aal: tokenAal(token),
    mfaEnrolled: hasVerifiedFactor(user.factors),
    user,
    accessToken: token,
  };
}

/**
 * Refuses writers whose account isn't set up or is suspended, banned or
 * deactivated. The web proxy already sends those users elsewhere, but API
 * routes skip the proxy, and the service role skips RLS, so it is checked
 * here for every write. null: carry on.
 */
export async function checkCanWrite(
  userId: string,
  /** Profile setup: no profile yet is fine. */
  options: { allowNoProfile?: boolean } = {},
): Promise<WriteFailure | null> {
  const { data: profile, error } = await createAdminClient()
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    console.error("[write] profile check failed:", error);
    return failure("Something went wrong. Please try again.", 500);
  }
  if (!profile && options.allowNoProfile) return null;
  const reason = writeBlockReason(
    profile
      ? {
          account_status: (profile as { account_status?: string | null }).account_status ?? null,
          suspended_until:
            (profile as { suspended_until?: string | null }).suspended_until ?? null,
        }
      : null,
  );
  return reason ? failure(reason, 403) : null;
}

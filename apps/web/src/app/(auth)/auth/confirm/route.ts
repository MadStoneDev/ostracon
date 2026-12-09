import { NextResponse } from "next/server";

import { createClient } from "@/utils/supabase/server";
import { completeSignIn, statelessAuthClient } from "@/lib/server/accounts";

/**
 * The magic link from the sign-in email (rewritten to our domain by
 * requestOTP). Verifies the token without touching cookies, then signs in:
 * whoever was signed in on this browser stays signed in (multiple accounts).
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const origin = process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3080";
  const tokenHash = searchParams.get("token_hash");
  const type = (searchParams.get("type") || "magiclink") as "magiclink" | "email";

  if (!tokenHash) {
    return NextResponse.redirect(`${origin}/auth?error=missing_token`);
  }

  const { data, error } = await statelessAuthClient().auth.verifyOtp({ token_hash: tokenHash, type });
  if (error || !data.session || !data.user) {
    console.error("Magic link verification failed:", error);
    return NextResponse.redirect(`${origin}/auth?error=invalid_or_expired_link`);
  }

  const activated = await completeSignIn(data.session);
  if (!activated.ok) {
    return NextResponse.redirect(
      `${origin}/auth?error=${activated.reason === "too_many" ? "too_many_accounts" : "auth_failed"}`,
    );
  }

  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", data.user.id)
    .maybeSingle();

  return NextResponse.redirect(`${origin}${profile?.username ? "/explore" : "/profile/setup"}`);
}

import { NextResponse } from "next/server";

import { createClient } from "@/utils/supabase/server";
import { keepPreviousAccount } from "@/lib/server/accounts";

/**
 * Supabase's own email links (PKCE code exchange). Our sign-in email links
 * to /auth/confirm instead; this stays for links Supabase sends itself.
 * Whoever was signed in before stays signed in (multiple accounts).
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const origin = process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3080";
  const code = searchParams.get("code");
  const rawNext = searchParams.get("next") ?? "/explore";
  // Same-site paths only.
  const next = /^\/(?![/\\])/.test(rawNext) ? rawNext : "/explore";

  if (code) {
    const supabase = await createClient();
    const {
      data: { session: previous },
    } = await supabase.auth.getSession();

    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error && data.user) {
      await keepPreviousAccount(previous, data.user.id);

      const { data: profile } = await supabase
        .from("profiles")
        .select("username")
        .eq("id", data.user.id)
        .maybeSingle();

      if (!profile?.username) {
        return NextResponse.redirect(`${origin}/profile/setup`);
      }

      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/auth?error=auth_failed`);
}

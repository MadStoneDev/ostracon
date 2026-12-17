import { rpcAs } from "@/lib/server/act-as";
import { type NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { updateSession } from "@/utils/supabase/middleware";
import { getPinLockState } from "@/utils/redis/pin-lock";
import { calculateAge } from "@/utils/validation";
import { MIN_AGE } from "@ostracon/shared/age";
import { PRIVACY_VERSION, TERMS_VERSION } from "@ostracon/shared/legal";
import { restrictedAccountRedirect } from "@ostracon/shared/account-access";
import { recordDeviceFromProxy } from "@/lib/server/accounts";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;

  const protectedRoutes = [
    "/admin",
    "/appeal",
    "/comment",
    "/connect",
    "/explore",
    "/locked",
    "/messages",
    "/notifications",
    "/post",
    "/profile",
    "/search",
    "/settings",
    "/story",
    "/switch",
    "/welcome",
  ];

  // Skip for static files and API routes
  if (
    path.startsWith("/_next") ||
    path.startsWith("/api") ||
    path.includes(".")
  ) {
    return NextResponse.next();
  }

  // Check if the path starts with any of the public route prefixes
  // Special handling for root path "/" to prevent it from matching everything
  const isPublicRoute = !protectedRoutes.some(
    (route) => path === route || path.startsWith(`${route}/`),
  );

  // Skip for public routes
  if (isPublicRoute) {
    return NextResponse.next();
  }

  // Check if user is authenticated
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    // Not authenticated - redirect to auth
    if (!user) {
      return NextResponse.redirect(new URL("/auth", request.url));
    }

    // Check MFA status — if user has 2FA enabled but session is aal1, redirect to verify
    if (path !== "/auth/mfa-verify" && path !== "/locked") {
      const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (
        aalData &&
        aalData.nextLevel === "aal2" &&
        aalData.currentLevel === "aal1"
      ) {
        return NextResponse.redirect(new URL("/auth/mfa-verify", request.url));
      }
    }

    // PIN lock. Users without a PIN skip this (no Valkey call). Users with a
    // PIN see /unavailable while Valkey is down, rather than being let through
    // or sent to /locked where unlocking cannot work.
    const lockState = await getPinLockState(user);
    if (lockState === "unavailable") {
      return redirectToUnavailable(request);
    }
    if (lockState === "locked" && path !== "/locked") {
      return NextResponse.redirect(new URL("/locked", request.url));
    }

    // Only perform this check on protected routes
    const [
      { data: profile, error },
      { data: privateProfile },
      { data: termsAccepted, error: termsError },
    ] = await Promise.all([
        // "*" rather than a column list so the app keeps working if it is
        // deployed before migration 006 (suspended_until).
        supabase
          .from("profiles")
          .select("*")
          .eq("id", user.id)
          .maybeSingle(),
        // Date of birth is private (owner-only table), not on profiles
        supabase
          .from("profile_private")
          .select("date_of_birth")
          .eq("user_id", user.id)
          .maybeSingle(),
        // Has the user accepted the current Terms and Privacy Policy?
        supabase
          .from("terms_acceptances")
          .select("accepted_at")
          .eq("user_id", user.id)
          .eq("terms_version", TERMS_VERSION)
          .eq("privacy_version", PRIVACY_VERSION)
          .limit(1)
          .maybeSingle(),
      ]);
    const dateOfBirth: string | null = privateProfile?.date_of_birth ?? null;

    // Allow profile setup page through — new users need to reach it
    if (path === "/profile/setup") {
      // If profile is fully set up, redirect to explore
      if (profile?.username && dateOfBirth) {
        return NextResponse.redirect(new URL("/explore", request.url));
      }
      // Otherwise let them through to complete setup (even if no profile row exists)
      return await updateSession(request);
    }

    // Profile doesn't exist — redirect to setup
    // This must come AFTER the /profile/setup check to avoid a redirect loop
    if (error || !profile) {
      return NextResponse.redirect(new URL("/profile/setup", request.url));
    }

    // For all other protected routes, require completed profile
    if (!profile.username || !dateOfBirth) {
      return NextResponse.redirect(new URL("/profile/setup", request.url));
    }

    // Age check
    const birthDate = new Date(dateOfBirth);
    const age = calculateAge(birthDate);

    if (age < MIN_AGE) {
      return NextResponse.redirect(new URL("/age-restricted", request.url));
    }

    // Account status. Suspended and banned users can still reach /appeal
    // (and /support, which is public) and sign out; every other protected
    // route sends them to /error, which links to those. They stay signed in
    // so an appeal can be tied to their account. See packages/shared/src/account-access.ts.
    const statusRedirect = restrictedAccountRedirect(
      profile.account_status,
      path,
      (profile as { suspended_until?: string | null }).suspended_until ?? null,
    );
    if (statusRedirect) {
      return NextResponse.redirect(new URL(statusRedirect, request.url));
    }

    // Terms acceptance: anyone who hasn't accepted the current versions is
    // asked to before going on. New users accept at /profile/setup (above).
    // A query error (e.g. migration 004 not run yet) lets them through, so a
    // database problem can't lock everyone out; it is logged.
    if (termsError) {
      console.error("[proxy] terms acceptance check failed:", termsError);
    } else if (!termsAccepted && path !== "/locked") {
      const url = new URL("/accept-terms", request.url);
      url.searchParams.set("next", path + request.nextUrl.search);
      return NextResponse.redirect(url);
    }

    const response = await updateSession(request);

    // Daily active users (admin stats): record today once per browser,
    // account and day (switching accounts counts the new one). A failure (e.g. migration 006 not run) is logged and ignored.
    // The same daily visit links this account to this browser's device id
    // (account_devices, migration 012; staff only).
    const today = `${activityDay()}:${user.id}`;
    if (request.cookies.get(ACTIVITY_COOKIE)?.value !== today) {
      await recordDeviceFromProxy(request, response, user.id);
      const { error: activityError } = await rpcAs(user.id, "touch_activity");
      if (activityError) {
        console.error("[proxy] activity record failed:", activityError.message);
      } else {
        response.cookies.set(ACTIVITY_COOKIE, today, {
          maxAge: 60 * 60 * 36,
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
        });
      }
    }

    return response;
  } catch (error) {
    console.error("Proxy error:", error);
    return NextResponse.redirect(new URL("/error", request.url));
  }
}

const ACTIVITY_COOKIE = "ost_active_day";

/** Today in Brisbane, as the database counts days (touch_activity). */
function activityDay(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Australia/Brisbane" });
}

function redirectToUnavailable(request: NextRequest) {
  const url = new URL("/unavailable", request.url);
  url.searchParams.set(
    "next",
    request.nextUrl.pathname + request.nextUrl.search,
  );
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (JSON routes check the caller themselves; matching them would
     *   make Next buffer every request body for the proxy, cutting uploads
     *   off at 10 MB)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    "/((?!api/|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

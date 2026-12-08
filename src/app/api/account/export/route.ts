import { NextResponse } from "next/server";
import { accountDataRateLimiter } from "@/utils/rate-limit";
import { apiAuth } from "@/lib/server/api-auth";
import { jsonError } from "@/lib/server/api";
import { buildAccountExport, emailAccountExport, exportFilename } from "@/lib/server/account-export";

/**
 * GET /api/account/export: the caller's data as one JSON file (session
 * cookie or Bearer token). `?format=email` instead emails the account a
 * signed download link (7 days), which suits the apps better than a
 * download. Open to suspended, banned and deactivated accounts too: it's
 * their data.
 */
export async function GET(request: Request) {
  const auth = await apiAuth(request, {
    allowRestricted: true,
    allowIncomplete: true,
    rateLimit: accountDataRateLimiter,
    rateLimitKey: "export",
  });
  if ("response" in auth) return auth.response;
  const { userId, supabase, email } = auth.user;

  const format = new URL(request.url).searchParams.get("format") ?? "json";
  if (format !== "json" && format !== "email") {
    return jsonError("format must be json or email", 400);
  }

  let bundle: Record<string, unknown>;
  try {
    bundle = await buildAccountExport(supabase, userId, email);
  } catch (error) {
    console.error("[account/export] build failed:", error);
    return jsonError("We couldn't put your export together. Please try again.", 500);
  }

  if (format === "email") {
    if (!email) return jsonError("Your account has no email address to send it to.", 400);
    try {
      const { expiresAt } = await emailAccountExport(bundle, userId, email);
      return NextResponse.json({ emailed: true, expiresAt: expiresAt.toISOString() }, { status: 202 });
    } catch (error) {
      console.error("[account/export] email failed:", error);
      return jsonError("We couldn't email your export. Please try again.", 502);
    }
  }

  return new NextResponse(JSON.stringify(bundle, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="${exportFilename()}"`,
      "Cache-Control": "no-store",
    },
  });
}

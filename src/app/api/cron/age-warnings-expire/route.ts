import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * Auto-suspend accounts whose age-verification warning has been unresolved
 * for more than WARNING_GRACE_DAYS. Users have that long to contact support
 * and verify; after that the account is suspended until a mod lifts it.
 *
 * Recommended schedule: daily.
 *   vercel.json: { "path": "/api/cron/age-warnings-expire", "schedule": "0 3 * * *" }
 */
const WARNING_GRACE_DAYS = 7;

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (
    !process.env.CRON_SECRET ||
    authHeader !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cutoff = new Date(
    Date.now() - WARNING_GRACE_DAYS * 86400000,
  ).toISOString();

  // Service role: account_status is protected in the database, and the cron
  // has no user session.
  const supabase = createAdminClient();

  const { data: expired, error } = await supabase
    .from("age_verification_warnings")
    .select("id, user_id")
    .is("resolved_at", null)
    .lt("issued_at", cutoff);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!expired || expired.length === 0) {
    return NextResponse.json({ suspended: 0 });
  }

  const nowIso = new Date().toISOString();
  const userIds = Array.from(new Set(expired.map((w) => w.user_id)));
  const warningIds = expired.map((w) => w.id);

  await supabase
    .from("age_verification_warnings")
    .update({ resolved_at: nowIso, resolution: "suspended" })
    .in("id", warningIds);

  await supabase
    .from("profiles")
    .update({ account_status: "suspended" })
    .in("id", userIds);

  // Audit — use one row per user suspended
  await supabase.from("moderation_audit_log").insert(
    userIds.map((uid) => ({
      actor_id: null,
      action: "user.age_warning.auto_suspend",
      target_type: "user",
      target_id: uid,
      reason: `Age warning unresolved > ${WARNING_GRACE_DAYS} days`,
      metadata: {},
    })),
  );

  return NextResponse.json({ suspended: userIds.length });
}

import { createClient } from "@/utils/supabase/server";
import { redirect } from "next/navigation";
import { writeBlockReason } from "@/lib/write-policy";
import { createAdminClient } from "@/utils/supabase/admin";

export type AdminContext = {
  userId: string;
  isAdmin: boolean;
  isModerator: boolean;
  username: string;
};

/**
 * Server-side gate for admin pages. Redirects non-staff to /explore.
 * Returns the caller's id, roles, and username for use in the page.
 */
export async function requireAdminContext(): Promise<AdminContext> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const { data: profile } = await supabase
    .from("profiles")
    .select("username, is_admin, is_moderator, account_status, suspended_until")
    .eq("id", user.id)
    .single();

  if (!profile || (!profile.is_admin && !profile.is_moderator)) {
    redirect("/explore");
  }
  // Staff writes use the service role, so a suspended or banned staff
  // account is stopped here.
  if (writeBlockReason(profile)) redirect("/explore");

  return {
    userId: user.id,
    isAdmin: !!profile.is_admin,
    isModerator: !!profile.is_moderator,
    username: profile.username,
  };
}

export type AuditEntry = {
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  reason?: string | null;
  metadata?: Record<string, unknown>;
};

/**
 * Record a privileged action. Callers must have already verified the actor
 * is a mod/admin (usually via requireAdminContext). Written with the service
 * role: users (staff included) can't write the audit log directly since
 * migration 006. Failures log and swallow so an audit hiccup never blocks the
 * underlying moderation action.
 */
export async function logAdminAction(
  actorId: string,
  entry: AuditEntry,
): Promise<void> {
  const { error } = await createAdminClient().from("moderation_audit_log").insert({
    actor_id: actorId,
    action: entry.action,
    target_type: entry.targetType ?? null,
    target_id: entry.targetId ?? null,
    reason: entry.reason ?? null,
    metadata: entry.metadata ?? {},
  });
  if (error) {
    console.error("Failed to write audit log:", error);
  }
}

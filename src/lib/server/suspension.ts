import { createAdminClient } from "@/utils/supabase/admin";

/**
 * What the suspended (or banned) person is told: when it ends, the rule and
 * the moderator's note, from the latest status change in the audit log
 * (written by set_account_status). Service role; only ever called for the
 * signed-in user's own account. Server only.
 */
export type RestrictionDetails = {
  until: string | null;
  rule: string | null;
  note: string | null;
  since: string | null;
};

export async function restrictionDetails(
  userId: string,
  status: "suspended" | "banned",
): Promise<RestrictionDetails> {
  const admin = createAdminClient();
  const [{ data: profile }, { data: entry }] = await Promise.all([
    admin.from("profiles").select("*").eq("id", userId).maybeSingle(),
    admin
      .from("moderation_audit_log")
      .select("reason, metadata, created_at")
      .eq("target_type", "user")
      .eq("target_id", userId)
      .eq("action", `user.${status}`)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const metadata = (entry?.metadata ?? {}) as { rule?: unknown };
  return {
    until: status === "suspended" ? ((profile as { suspended_until?: string | null } | null)?.suspended_until ?? null) : null,
    rule: typeof metadata.rule === "string" && metadata.rule ? metadata.rule : null,
    note: typeof entry?.reason === "string" && entry.reason.trim() ? entry.reason.trim() : null,
    since: (entry?.created_at as string | null) ?? null,
  };
}

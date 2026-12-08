import { createClient } from "@/utils/supabase/server";
import { IconScale } from "@tabler/icons-react";
import AppealReviewActions from "@/components/admin/appeal-review-actions";
import { AdminCard, AdminEmpty, AdminHeader, KindLabel, Meta, Pill } from "@/components/admin/admin-ui";

export default async function AdminAppeals() {
  const supabase = await createClient();

  const [{ data: flagAppeals }, { data: reportAppeals }] = await Promise.all([
    supabase
      .from("flag_appeals")
      .select("id, reason, status, created_at, user_id")
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("report_appeals")
      .select("id, reason, status, created_at, user_id")
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const rows = [
    ...(flagAppeals ?? []).map((a) => ({
      key: `flag-${a.id}`,
      kind: "flag" as const,
      id: a.id,
      reason: a.reason,
      createdAt: a.created_at,
      appealedBy: a.user_id,
    })),
    ...(reportAppeals ?? []).map((a) => ({
      key: `report-${a.id}`,
      kind: "report" as const,
      id: a.id,
      reason: a.reason,
      createdAt: a.created_at,
      appealedBy: a.user_id,
    })),
  ].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));

  return (
    <div className="flex flex-col gap-6">
      <AdminHeader
        title="Appeals"
        description="Users contesting moderation actions. Review with care: this is the backstop."
      >
        {rows.length > 0 && <Pill tone="neutral">{rows.length} pending</Pill>}
      </AdminHeader>

      {rows.length === 0 ? (
        <AdminEmpty icon={<IconScale stroke={1.5} />} title="No pending appeals." />
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => (
            <li key={row.key}>
              <AdminCard padded>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <KindLabel>{row.kind} appeal</KindLabel>
                  <span className="ml-auto text-ui-sm tabular-nums text-pencil">
                    {row.createdAt
                      ? new Date(row.createdAt).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })
                      : ""}
                  </span>
                </div>
                <p className="text-ui-lg text-ink">{row.reason}</p>
                <Meta>
                  <span className="font-mono">from {row.appealedBy.slice(0, 12)}…</span>
                </Meta>
                <AppealReviewActions appealId={row.id} type={row.kind} />
              </AdminCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

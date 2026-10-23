import { createClient } from "@/utils/supabase/server";
import { IconScale } from "@tabler/icons-react";
import AppealReviewActions from "@/components/admin/appeal-review-actions";

export default async function AdminAppeals() {
  const supabase = await createClient();

  const [{ data: flagAppeals }, { data: reportAppeals }] = await Promise.all([
    supabase
      .from("flag_appeals")
      .select("id, reason, status, created_at, appealed_by")
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("report_appeals")
      .select("id, reason, status, created_at, appealed_by")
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
      appealedBy: a.appealed_by,
    })),
    ...(reportAppeals ?? []).map((a) => ({
      key: `report-${a.id}`,
      kind: "report" as const,
      id: a.id,
      reason: a.reason,
      createdAt: a.created_at,
      appealedBy: a.appealed_by,
    })),
  ].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));

  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl font-bold">Appeals</h1>
        <p className="text-sm opacity-60">
          Users contesting moderation actions. Review with care — this is the backstop.
        </p>
      </header>

      {rows.length === 0 ? (
        <div className="py-16 text-center rounded-xl bg-neutral-50 dark:bg-neutral-900/50">
          <IconScale size={32} className="mx-auto opacity-30 mb-3" />
          <p className="text-sm opacity-60">No pending appeals.</p>
        </div>
      ) : (
        <ul className="grid gap-2">
          {rows.map((row) => (
            <li
              key={row.key}
              className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800"
            >
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded bg-primary/10 text-primary">
                  {row.kind} appeal
                </span>
                <span className="text-xs opacity-50 ml-auto">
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
              <p className="mt-2 text-sm">{row.reason}</p>
              <p className="mt-2 text-xs opacity-50 font-mono">
                from {row.appealedBy.slice(0, 12)}…
              </p>
              <AppealReviewActions appealId={row.id} type={row.kind} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

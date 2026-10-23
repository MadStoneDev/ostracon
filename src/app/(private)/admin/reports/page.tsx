import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import { IconFlag3, IconAlertTriangle, IconUserX } from "@tabler/icons-react";
import ReportActions from "@/components/admin/report-actions";
import IssueAgeWarningButton from "@/components/admin/issue-age-warning-button";

export default async function AdminReports() {
  const supabase = await createClient();

  const [{ data: autoFlags }, { data: postFlags }, { data: userReports }] = await Promise.all([
    supabase
      .from("posts_moderation")
      .select("id, post_id, reason, risk_level, status, created_at, reported_by")
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("fragment_flags")
      .select("id, fragment_id, reporter_id, reason, details, created_at")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("user_reports")
      .select("id, reporter_id, reported_user_id, reason, details, created_at")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const rows = [
    ...(autoFlags ?? []).map((r) => ({
      key: `auto-${r.id}`,
      id: r.id,
      kind: "auto" as const,
      title: `Auto-flag · risk ${r.risk_level}`,
      targetHref: `/post/${r.post_id}`,
      targetLabel: `post ${r.post_id.slice(0, 8)}`,
      reason: r.reason,
      detail: null as string | null,
      createdAt: r.created_at,
      postId: r.post_id as string | undefined,
      underage: false,
      reportedUserId: undefined as string | undefined,
    })),
    ...(postFlags ?? []).map((r) => ({
      key: `postflag-${r.id}`,
      id: r.id,
      kind: "post" as const,
      title: "Post reported",
      targetHref: `/post/${r.fragment_id}`,
      targetLabel: `post ${r.fragment_id.slice(0, 8)}`,
      reason: r.reason,
      detail: r.details,
      createdAt: r.created_at,
      postId: r.fragment_id as string | undefined,
      underage: false,
      reportedUserId: undefined as string | undefined,
    })),
    ...(userReports ?? []).map((r) => {
      const isUnderage = r.reason?.startsWith("[UNDERAGE]");
      return {
        key: `userreport-${r.id}`,
        id: r.id,
        kind: "user" as const,
        title: isUnderage ? "⚠️ Underage report" : "User reported",
        targetHref: `/admin/users?q=${r.reported_user_id}`,
        targetLabel: `user ${r.reported_user_id.slice(0, 8)}`,
        reason: r.reason,
        detail: r.details,
        createdAt: r.created_at,
        postId: undefined as string | undefined,
        underage: !!isUnderage,
        reportedUserId: r.reported_user_id,
      };
    }),
  ].sort((a, b) =>
    (b.createdAt ?? "").localeCompare(a.createdAt ?? ""),
  );

  return (
    <div className="grid gap-6">
      <header className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold">Reports</h1>
          <p className="text-sm opacity-60">
            Auto-flags, user reports, and appeals across the site.
          </p>
        </div>
        <div className="text-sm px-3 py-1.5 rounded-full bg-neutral-100 dark:bg-neutral-800">
          {rows.length} open
        </div>
      </header>

      {rows.length === 0 ? (
        <div className="py-16 text-center rounded-xl bg-neutral-50 dark:bg-neutral-900/50">
          <IconFlag3 size={32} className="mx-auto opacity-30 mb-3" />
          <p className="text-sm opacity-60">Nothing in the queue. 🎉</p>
        </div>
      ) : (
        <ul className="grid gap-2">
          {rows.map((row) => (
            <li
              key={row.key}
              className={`p-4 rounded-xl border transition-colors ${
                row.underage
                  ? "border-rose-500/60 bg-rose-500/5 hover:border-rose-500"
                  : "border-neutral-200 dark:border-neutral-800 hover:border-primary/40"
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`p-2 rounded-md flex-shrink-0 ${
                    row.kind === "auto"
                      ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                      : row.kind === "user"
                        ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                        : "bg-primary/10 text-primary"
                  }`}
                >
                  {row.kind === "auto" ? (
                    <IconAlertTriangle size={16} />
                  ) : row.kind === "user" ? (
                    <IconUserX size={16} />
                  ) : (
                    <IconFlag3 size={16} />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold">{row.title}</span>
                    <Link
                      href={row.targetHref}
                      className="text-xs font-mono text-primary hover:underline"
                    >
                      {row.targetLabel}
                    </Link>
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
                  <div className="mt-1 text-sm">{row.reason}</div>
                  {row.detail && (
                    <p className="mt-1 text-xs opacity-70 line-clamp-3">{row.detail}</p>
                  )}
                  <ReportActions kind={row.kind} id={row.id} postId={row.postId} />
                  {row.underage && row.reportedUserId && (
                    <IssueAgeWarningButton
                      userId={row.reportedUserId}
                      reportId={row.id}
                    />
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

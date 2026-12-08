import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { requireAdminContext } from "@/utils/admin";
import { loadQueue } from "@/lib/admin/queue";
import { ageMs, nowMs, slaLevel } from "@/lib/admin/queue-policy";
import {
  IconFlag3,
  IconScale,
  IconBuildingCommunity,
  IconAlertTriangle,
  IconClock,
} from "@tabler/icons-react";

async function count(
  supabase: Awaited<ReturnType<typeof createClient>>,
  table: string,
  builder: (q: any) => any,
) {
  const { count: c } = await builder(
    supabase.from(table).select("*", { count: "exact", head: true }),
  );
  return c ?? 0;
}

type WindowStats = {
  days: number;
  signups: number;
  active_users: number;
  avg_daily_active: number;
  posts: number;
  reports_opened: number;
  reports_resolved: number;
  median_minutes_to_resolve: number | null;
};

type HeadlineStats = {
  today: WindowStats;
  week: WindowStats;
  month: WindowStats;
  open_reports: number;
};

function minutesLabel(m: number | null | undefined): string {
  if (m === null || m === undefined) return "–";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
}

export const dynamic = "force-dynamic";

export default async function AdminOverview() {
  await requireAdminContext();
  const supabase = await createClient();
  const admin = createAdminClient();

  const [
    { data: statsData, error: statsError },
    queue,
    openAppeals,
    openAgeWarnings,
    communities,
  ] = await Promise.all([
    // Sign-ups, active users, posts, reports and time to resolve (migration 006).
    admin.rpc("admin_headline_stats"),
    loadQueue(),
    count(supabase, "appeals", (q) => q.eq("status", "pending")).catch(() => 0),
    count(supabase, "age_verification_warnings", (q) => q.is("resolved_at", null)),
    count(supabase, "communities", (q) => q),
  ]);
  if (statsError) console.error("[admin] headline stats:", statsError);
  const stats = statsData as HeadlineStats | null;

  const now = nowMs();
  const topCount = queue.filter((i) => i.top).length;
  const amberOrRed = queue.filter((i) => slaLevel(ageMs(i.createdAt, now)) !== "ok").length;
  const overdue = queue.filter((i) => slaLevel(ageMs(i.createdAt, now)) === "red").length;

  const windows: { key: keyof Pick<HeadlineStats, "today" | "week" | "month">; label: string }[] = [
    { key: "today", label: "Today" },
    { key: "week", label: "7 days" },
    { key: "month", label: "30 days" },
  ];
  const rows: { label: string; hint?: string; value: (w: WindowStats) => string }[] = [
    { label: "Sign-ups", value: (w) => w.signups.toLocaleString() },
    {
      label: "Daily active users",
      hint: "Average per day (unique in brackets)",
      value: (w) =>
        w.days === 1
          ? w.active_users.toLocaleString()
          : `${w.avg_daily_active.toLocaleString()} (${w.active_users.toLocaleString()})`,
    },
    { label: "Posts", value: (w) => w.posts.toLocaleString() },
    { label: "Reports opened", value: (w) => w.reports_opened.toLocaleString() },
    {
      label: "Median time to resolve",
      hint: "Reports resolved in the period",
      value: (w) => minutesLabel(w.median_minutes_to_resolve),
    },
  ];

  return (
    <div className="grid gap-6 min-w-0">
      <header>
        <h1 className="text-2xl font-bold">Overview</h1>
        <p className="text-sm opacity-60">Site-wide health and workload at a glance.</p>
      </header>

      <section className="grid gap-3 grid-cols-2 lg:grid-cols-3">
        <StatCard
          icon={<IconFlag3 size={18} />}
          label="Open in queue"
          value={queue.length}
          hint={
            topCount > 0
              ? `${topCount} top priority`
              : amberOrRed > 0
                ? `${amberOrRed} over 12 hours`
                : "Nothing urgent"
          }
          emphasis={topCount > 0 || overdue > 0}
          href={topCount > 0 ? "/admin/reports?f=top" : "/admin/reports"}
        />
        <StatCard
          icon={<IconClock size={18} />}
          label="Over 20 hours"
          value={overdue}
          hint="Target: 24 hours"
          emphasis={overdue > 0}
          href="/admin/reports?f=late"
        />
        <StatCard
          icon={<IconScale size={18} />}
          label="Open appeals"
          value={openAppeals}
          hint="Awaiting review"
          emphasis={openAppeals > 0}
          href="/admin/appeals"
        />
        <StatCard
          icon={<IconAlertTriangle size={18} />}
          label="Age warnings"
          value={openAgeWarnings}
          hint="Unresolved underage flags"
          emphasis={openAgeWarnings > 0}
          href="/admin/warnings"
        />
        <StatCard
          icon={<IconBuildingCommunity size={18} />}
          label="Communities"
          value={communities}
          hint="Active spaces"
          href="/admin/communities"
        />
      </section>

      <section className="grid gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wide opacity-70">Headline stats</h2>
        {!stats ? (
          <p className="text-sm opacity-60">
            Stats aren&apos;t available yet (run migration 006).
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-wide opacity-60">
                  <th className="text-left font-semibold p-3"></th>
                  {windows.map((w) => (
                    <th key={w.key} className="text-right font-semibold p-3 whitespace-nowrap">
                      {w.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.label} className="border-t border-neutral-200 dark:border-neutral-800">
                    <th className="text-left font-medium p-3">
                      {row.label}
                      {row.hint && <div className="text-[10px] font-normal opacity-50">{row.hint}</div>}
                    </th>
                    {windows.map((w) => (
                      <td key={w.key} className="text-right p-3 tabular-nums font-semibold whitespace-nowrap">
                        {row.value(stats[w.key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs opacity-50">
          Days are counted in Brisbane time. Active users are counted from migration 006 onwards.
        </p>
      </section>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  hint,
  emphasis,
  href,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  hint?: string;
  emphasis?: boolean;
  href?: string;
}) {
  const className = `p-5 rounded-xl border transition-all ${
    emphasis
      ? "border-amber-500/40 bg-amber-500/5"
      : "border-neutral-200 dark:border-neutral-800"
  } ${href ? "hover:border-primary cursor-pointer" : ""}`;
  const body = (
    <>
      <div className="flex items-center gap-2 text-xs font-semibold opacity-70 uppercase tracking-wide">
        <span className={emphasis ? "text-amber-600 dark:text-amber-400" : "text-primary"}>{icon}</span>
        {label}
      </div>
      <div className="mt-2 text-3xl font-bold tabular-nums">
        {value.toLocaleString()}
      </div>
      {hint && <div className="mt-1 text-xs opacity-60">{hint}</div>}
    </>
  );
  if (href) {
    // Using plain <a> so server component doesn't need Link import here — layout is server
    return (
      <a href={href} className={className}>
        {body}
      </a>
    );
  }
  return <div className={className}>{body}</div>;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- rows from untyped Supabase queries */
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { requireAdminContext } from "@/utils/admin";
import { loadQueue } from "@/lib/admin/queue";
import { ageMs, nowMs, slaLevel } from "@/lib/admin/queue-policy";
import {
  AdminCard,
  AdminEmpty,
  AdminHeader,
  AdminSection,
  AdminTable,
  StatTile,
} from "@/components/admin/admin-ui";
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
    <div className="flex min-w-0 flex-col gap-6">
      <AdminHeader title="Overview" description="Site-wide health and workload at a glance." />

      <section aria-label="Workload" className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatTile
          icon={<IconFlag3 stroke={1.5} />}
          label="Open in queue"
          value={queue.length.toLocaleString()}
          hint={
            topCount > 0
              ? `${topCount} top priority`
              : amberOrRed > 0
                ? `${amberOrRed} over 12 hours`
                : "Nothing urgent"
          }
          tone={topCount > 0 || overdue > 0 ? "urgent" : amberOrRed > 0 ? "due" : "neutral"}
          href={topCount > 0 ? "/admin/reports?f=top" : "/admin/reports"}
        />
        <StatTile
          icon={<IconClock stroke={1.5} />}
          label="Over 20 hours"
          value={overdue.toLocaleString()}
          hint="Target: 24 hours"
          tone={overdue > 0 ? "urgent" : "neutral"}
          href="/admin/reports?f=late"
        />
        <StatTile
          icon={<IconScale stroke={1.5} />}
          label="Open appeals"
          value={openAppeals.toLocaleString()}
          hint="Awaiting review"
          tone={openAppeals > 0 ? "due" : "neutral"}
          href="/admin/appeals"
        />
        <StatTile
          icon={<IconAlertTriangle stroke={1.5} />}
          label="Age warnings"
          value={openAgeWarnings.toLocaleString()}
          hint="Unresolved underage flags"
          tone={openAgeWarnings > 0 ? "due" : "neutral"}
          href="/admin/warnings"
        />
        <StatTile
          icon={<IconBuildingCommunity stroke={1.5} />}
          label="Communities"
          value={communities.toLocaleString()}
          hint="Active spaces"
          href="/admin/communities"
        />
      </section>

      <AdminSection
        title="Headline stats"
        bare
        footer="Days are counted in Brisbane time. Active users are counted from migration 006 onwards."
      >
        {!stats ? (
          <AdminEmpty title="Stats aren't available yet" description="Run migration 006." />
        ) : (
          <>
            {/* Phones: one card per measure, the three periods side by side. */}
            <AdminCard as="ul" className="md:hidden">
              {rows.map((row) => (
                <li key={row.label} className="flex flex-col gap-2 px-4 py-3">
                  <div className="flex flex-col">
                    <span className="text-ui-lg font-medium">{row.label}</span>
                    {row.hint && <span className="text-ui-xs text-pencil">{row.hint}</span>}
                  </div>
                  <dl className="grid grid-cols-3 gap-2">
                    {windows.map((w) => (
                      <div key={w.key} className="flex flex-col">
                        <dt className="text-ui-xs text-pencil">{w.label}</dt>
                        <dd className="font-reading text-title font-medium tabular-nums">
                          {row.value(stats[w.key])}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </AdminCard>
            <AdminTable className="hidden md:block">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">Measure</span>
                  </th>
                  {windows.map((w) => (
                    <th key={w.key} scope="col" className="!text-right whitespace-nowrap">
                      {w.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.label}>
                    <th scope="row" className="!text-ui !font-medium !normal-case !tracking-normal !text-ink">
                      {row.label}
                      {row.hint && <div className="text-ui-xs font-normal text-pencil">{row.hint}</div>}
                    </th>
                    {windows.map((w) => (
                      <td key={w.key} className="whitespace-nowrap text-right font-reading text-title font-medium tabular-nums">
                        {row.value(stats[w.key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </AdminTable>
          </>
        )}
      </AdminSection>
    </div>
  );
}

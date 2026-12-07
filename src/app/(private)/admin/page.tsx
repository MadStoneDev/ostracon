import { createClient } from "@/utils/supabase/server";
import { IconUsers, IconUserPlus, IconPencilPlus, IconFlag3, IconScale, IconBuildingCommunity, IconAlertTriangle } from "@tabler/icons-react";

function pastIso(days: number): string {
  return new Date(Date.now() - days * 86400000).toISOString();
}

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

export default async function AdminOverview() {
  const supabase = await createClient();

  const day = pastIso(1);
  const week = pastIso(7);

  const [
    users,
    signups1d,
    signups7d,
    posts1d,
    posts7d,
    openReports,
    openMessageReports,
    openSelfHarmDms,
    openSelfHarmPosts,
    openWorriedFlags,
    openImageFlags,
    openAppeals,
    openAgeWarnings,
    communities,
    repeatBlockedSenders,
  ] = await Promise.all([
    count(supabase, "profiles", (q) => q),
    count(supabase, "profiles", (q) => q.gte("created_at", day)),
    count(supabase, "profiles", (q) => q.gte("created_at", week)),
    count(supabase, "fragments", (q) =>
      q.eq("is_draft", false).gte("published_at", day),
    ),
    count(supabase, "fragments", (q) =>
      q.eq("is_draft", false).gte("published_at", week),
    ),
    count(supabase, "posts_moderation", (q) => q.eq("status", "pending")),
    count(supabase, "message_reports", (q) => q.eq("status", "pending")),
    count(supabase, "message_reports", (q) =>
      q.eq("status", "pending").eq("reason", "self_harm"),
    ),
    // Self-harm language in posts and comments (migration 005).
    count(supabase, "posts_moderation", (q) =>
      q.eq("status", "pending").eq("reason", "self_harm"),
    ),
    // "Worried about this person" and self-harm post reports.
    count(supabase, "fragment_flags", (q) =>
      q.in("reason", ["worried", "self_harm"]),
    ),
    count(supabase, "images_moderation", (q) => q.eq("status", "pending")),
    count(supabase, "appeals", (q) => q.eq("status", "pending")).catch(() => 0),
    count(supabase, "age_verification_warnings", (q) => q.is("resolved_at", null)),
    count(supabase, "communities", (q) => q),
    // Senders with 3+ blocked DMs in 24 hours (migration 004).
    supabase
      .rpc("get_repeat_blocked_dm_senders")
      .then(({ data }) => (Array.isArray(data) ? data.length : 0)),
  ]);

  const openSelfHarm = openSelfHarmDms + openSelfHarmPosts + openWorriedFlags;
  const queueParts = [
    openMessageReports > 0 ? `${openMessageReports} DM` : null,
    openImageFlags > 0 ? `${openImageFlags} image` : null,
    repeatBlockedSenders > 0
      ? `${repeatBlockedSenders} repeat blocked sender${repeatBlockedSenders === 1 ? "" : "s"}`
      : null,
  ].filter(Boolean);
  const reportsHint =
    openSelfHarm > 0
      ? `${openSelfHarm} self-harm or worried · top priority`
      : queueParts.length > 0
        ? `Pending moderation queue (${queueParts.join(", ")})`
        : "Pending moderation queue";

  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl font-bold">Overview</h1>
        <p className="text-sm opacity-60">Site-wide health and workload at a glance.</p>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          icon={<IconUsers size={18} />}
          label="Total users"
          value={users}
          hint="All registered accounts"
        />
        <StatCard
          icon={<IconUserPlus size={18} />}
          label="New users (24h)"
          value={signups1d}
          hint={`${signups7d} in last 7 days`}
        />
        <StatCard
          icon={<IconPencilPlus size={18} />}
          label="Posts (24h)"
          value={posts1d}
          hint={`${posts7d} in last 7 days`}
        />
        <StatCard
          icon={<IconFlag3 size={18} />}
          label="Open reports"
          value={openReports + openMessageReports + openImageFlags + repeatBlockedSenders}
          hint={reportsHint}
          emphasis={openReports + openMessageReports + openImageFlags + repeatBlockedSenders > 0}
          href="/admin/reports"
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

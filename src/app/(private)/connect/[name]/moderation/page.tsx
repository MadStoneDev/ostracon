import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { IconFlag3, IconAlertTriangle, IconArrowLeft } from "@tabler/icons-react";
import { createClient } from "@/utils/supabase/server";
import ReportActions from "@/components/admin/report-actions";

interface PageProps {
  params: Promise<{ name: string }>;
}

export default async function CommunityModeration({ params }: PageProps) {
  const { name } = await params;
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const { data: community } = await supabase
    .from("communities")
    .select("id, name, display_name")
    .eq("name", name)
    .single();
  if (!community) notFound();

  const { data: membership } = await supabase
    .from("community_members")
    .select("role")
    .eq("community_id", community.id)
    .eq("user_id", user.id)
    .single();

  if (!membership || !["admin", "moderator"].includes(membership.role)) {
    redirect(`/connect/${name}`);
  }

  const [{ data: autoFlags }, { data: postFlags }] = await Promise.all([
    supabase
      .from("posts_moderation")
      .select("id, post_id, reason, risk_level, status, created_at")
      .eq("community_id", community.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("fragment_flags")
      .select("id, fragment_id, reporter_id, reason, details, created_at")
      .eq("community_id", community.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const rows = [
    ...(autoFlags ?? []).map((r) => ({
      key: `auto-${r.id}`,
      id: r.id,
      kind: "auto" as const,
      title: `Auto-flag · risk ${r.risk_level}`,
      postId: r.post_id,
      reason: r.reason,
      detail: null as string | null,
      createdAt: r.created_at,
    })),
    ...(postFlags ?? []).map((r) => ({
      key: `postflag-${r.id}`,
      id: r.id,
      kind: "post" as const,
      title: "Post reported",
      postId: r.fragment_id,
      reason: r.reason,
      detail: r.details,
      createdAt: r.created_at,
    })),
  ].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));

  return (
    <div className="max-w-4xl mx-auto p-4 grid gap-6 pb-[70px]">
      <div>
        <Link
          href={`/connect/${name}`}
          className="press -ml-2 mb-2 inline-flex min-h-tap w-fit items-center gap-1 rounded-pill px-2 text-ui text-pencil hover:bg-sand hover:text-ink"
        >
          <IconArrowLeft size={16} stroke={1.5} aria-hidden="true" /> Back to {community.display_name}
        </Link>
        <h1 className="font-reading text-h1 font-medium text-ink">Moderation</h1>
        <p className="mt-1 text-ui text-pencil">
          Reports against posts in {community.display_name}. Resolving here doesn&apos;t
          remove the site-wide flag if one exists.
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="py-16 text-center rounded-card-lg bg-sand">
          <IconFlag3 size={32} stroke={1.5} className="mx-auto text-pencil mb-3" aria-hidden="true" />
          <p className="text-ui text-pencil">Nothing in the queue for this community.</p>
        </div>
      ) : (
        <ul className="grid gap-2">
          {rows.map((row) => (
            <li
              key={row.key}
              className="p-4 rounded-card border border-rule bg-sheet transition-colors duration-200 ease-out hover:border-rule-strong"
            >
              <div className="flex items-start gap-3">
                <div
                  className={`p-2 rounded-field flex-shrink-0 ${
                    row.kind === "auto"
                      ? "bg-amber-tint text-amber-ink"
                      : "bg-coral-tint text-ink"
                  }`}
                >
                  {row.kind === "auto" ? (
                    <IconAlertTriangle size={16} stroke={1.5} aria-hidden="true" />
                  ) : (
                    <IconFlag3 size={16} stroke={1.5} aria-hidden="true" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-ui font-semibold text-ink">{row.title}</span>
                    <Link
                      href={`/post/${row.postId}`}
                      className="tap-extend text-ui-xs font-mono text-coral-ink underline-offset-2 hover:underline"
                    >
                      post {row.postId.slice(0, 8)}
                    </Link>
                    <span className="text-ui-xs text-pencil ml-auto">
                      {row.createdAt
                        ? new Date(row.createdAt).toLocaleString()
                        : ""}
                    </span>
                  </div>
                  <div className="mt-1 text-ui text-ink">{row.reason}</div>
                  {row.detail && (
                    <p className="mt-1 text-ui-sm text-pencil line-clamp-3">{row.detail}</p>
                  )}
                  <ReportActions
                    kind={row.kind}
                    id={row.id}
                    postId={row.postId}
                    scope="community"
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

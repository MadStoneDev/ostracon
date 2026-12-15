import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { IconFlag3, IconAlertTriangle, IconArrowLeft } from "@tabler/icons-react";
import { createClient } from "@/utils/supabase/server";
import { listCommunityReports } from "@/lib/server/community-moderation";
import { CommunityReportActions } from "@/components/communities/community-report-actions";
import { COMMUNITY_MOD_TEXT } from "@ostracon/shared/community-admin";

interface PageProps {
  params: Promise<{ name: string }>;
}

/**
 * A community's reports queue (owners, admins and moderators): resolve a
 * report, or remove the post or comment. The same list as the app's
 * Reports screen (GET /api/communities/:name/reports, F.28).
 */
export default async function CommunityModeration({ params }: PageProps) {
  const { name } = await params;
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const result = await listCommunityReports({ userId: user.id, supabase }, name);
  if (!result.success) {
    if (result.status === 404) notFound();
    redirect(`/connect/${name}`);
  }
  const { community, reports } = result;

  return (
    <div className="max-w-4xl mx-auto p-4 grid gap-6 pb-[70px]">
      <div>
        <Link
          href={`/connect/${name}`}
          className="press -ml-2 mb-2 inline-flex min-h-tap w-fit items-center gap-1 rounded-pill px-2 text-ui text-pencil hover:bg-sand hover:text-ink"
        >
          <IconArrowLeft size={16} stroke={1.5} aria-hidden="true" /> Back to {community.displayName}
        </Link>
        <h1 className="font-reading text-h1 font-medium text-ink">Moderation</h1>
        <p className="mt-1 text-ui text-pencil">{COMMUNITY_MOD_TEXT.queueIntro(community.displayName)}</p>
      </div>

      {reports.length === 0 ? (
        <div className="py-16 text-center rounded-card-lg bg-sand">
          <IconFlag3 size={32} stroke={1.5} className="mx-auto text-pencil mb-3" aria-hidden="true" />
          <p className="text-ui text-pencil">{COMMUNITY_MOD_TEXT.queueEmpty}</p>
        </div>
      ) : (
        <ul className="grid gap-2">
          {reports.map((row) => (
            <li
              key={`${row.kind}-${row.id}`}
              className="p-4 rounded-card border border-rule bg-sheet transition-colors duration-200 ease-out hover:border-rule-strong"
            >
              <div className="flex items-start gap-3">
                <div
                  className={`p-2 rounded-field flex-shrink-0 ${
                    row.kind === "auto" ? "bg-amber-tint text-amber-ink" : "bg-coral-tint text-ink"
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
                      href={row.commentId ? `/post/${row.postId}#comment-${row.commentId}` : `/post/${row.postId}`}
                      className="tap-extend text-ui-xs font-mono text-coral-ink underline-offset-2 hover:underline"
                    >
                      {row.commentId ? `comment ${row.commentId.slice(0, 8)}` : `post ${row.postId.slice(0, 8)}`}
                    </Link>
                    <span className="text-ui-xs text-pencil ml-auto">
                      {row.createdAt ? new Date(row.createdAt).toLocaleString() : ""}
                    </span>
                  </div>
                  <div className="mt-1 text-ui text-ink">{row.reason}</div>
                  {row.details && <p className="mt-1 text-ui-sm text-pencil line-clamp-3">{row.details}</p>}
                  <CommunityReportActions communityName={community.name} report={row} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

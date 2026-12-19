import Link from "next/link";
import { notFound } from "next/navigation";
import { IconChevronRight } from "@tabler/icons-react";
import { requireAdminContext } from "@/utils/admin";
import { loadUserHistory } from "@/lib/admin/context";
import UserHistoryPanel from "@/components/admin/user-history-panel";
import ModerationActions from "@/components/admin/moderation-actions";
import RemoveContentButton from "@/components/admin/remove-content-button";
import { PlusControls, UnscheduleButton } from "@/components/admin/plus-controls";
import { SUBSCRIBER_STATE_LABELS } from "@/lib/admin/subscriber-state";
import { accountsOnSameDevice } from "@/lib/server/device-links";
import { AdminCard, AdminHeader, AdminLink, AdminRow, AdminSection, Meta } from "@/components/admin/admin-ui";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function when(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * One user: status, warnings, reports for and against, Ostracon+, recent
 * posts and staff history, with the same actions as the queue.
 */
export default async function AdminUserPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await requireAdminContext();
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();

  const [history, deviceLinks] = await Promise.all([loadUserHistory(id), accountsOnSameDevice(id)]);
  if (!history) notFound();
  const p = history.profile;
  const isSelf = p.id === ctx.userId;
  const canAct = !isSelf && (ctx.isAdmin || (!p.isAdmin && !p.isModerator));

  return (
    <div className="flex min-w-0 flex-col gap-6 pb-40 md:pb-0">
      <AdminHeader title={`@${p.username}`} back={{ href: "/admin/users", label: "Users" }} />

      <UserHistoryPanel history={history} showEmail linkToUser={false} />

      <AdminSection title="Ostracon+">
        <AdminRow className="justify-center gap-3">
          {history.subscription ? (
            <p className="text-ui text-ink">
              {SUBSCRIBER_STATE_LABELS[history.subscription.state]}
              {history.subscription.granted
                ? " · given by staff"
                : history.subscription.packageName
                  ? ` · ${history.subscription.packageName}`
                  : ""}
              {history.subscription.periodEnd
                ? ` · ${history.subscription.granted ? "until" : "period ends"} ${when(history.subscription.periodEnd)}`
                : history.subscription.granted && history.subscription.state === "active"
                  ? " · no end"
                  : ""}
            </p>
          ) : (
            <p className="text-ui text-pencil">Not a supporter.</p>
          )}
          {ctx.isAdmin && <PlusControls userId={p.id} username={p.username} hasGrant={history.hasGrant} />}
        </AdminRow>
      </AdminSection>

      {history.scheduledPosts > 0 && (
        <AdminSection title="Scheduled posts">
          <AdminRow className="justify-center gap-3">
            <p className="text-ui text-ink">
              {history.scheduledPosts === 1 ? "1 post waiting." : `${history.scheduledPosts} posts waiting.`}{" "}
              {p.status === "active"
                ? "They go up at their times."
                : "Held until the suspension ends, or until you move them to drafts."}
            </p>
            {canAct && <UnscheduleButton userId={p.id} username={p.username} />}
          </AdminRow>
        </AdminSection>
      )}

      <AdminSection
        title="Recent posts"
        bare
        action={
          <AdminLink
            href={`/profile/${p.username}`}
            className="-mr-2 inline-flex min-h-tap items-center rounded-pill px-2 text-ui-sm"
          >
            Open profile
          </AdminLink>
        }
      >
        {history.recentPosts.length === 0 ? (
          <AdminCard>
            <AdminRow className="justify-center">
              <p className="text-ui text-pencil">No published posts.</p>
            </AdminRow>
          </AdminCard>
        ) : (
          <AdminCard as="ul">
            {history.recentPosts.map((post) => (
              <li key={post.id} className="flex items-center gap-2 pr-2">
                <Link
                  href={`/post/${post.id}`}
                  className="flex min-h-14 min-w-0 flex-1 flex-col gap-0.5 px-4 py-3 transition-colors duration-160 ease-out hover:bg-paper/70 focus-visible:-outline-offset-2"
                >
                  <Meta className="text-ui-xs">
                    {when(post.createdAt)}
                    {post.anonymous && " · posted anonymously"}
                    {post.removed && " · removed"}
                  </Meta>
                  {post.title && <span className="truncate text-ui font-semibold text-ink">{post.title}</span>}
                  <span className="line-clamp-2 break-words text-ui text-ink">{post.snippet}</span>
                </Link>
                {canAct && !post.removed && <RemoveContentButton type="post" id={post.id} />}
              </li>
            ))}
          </AdminCard>
        )}
      </AdminSection>

      {/* Staff only, never shown to users (migration 012). */}
      <AdminSection
        title="Accounts on this device"
        bare
        footer={
          deviceLinks && deviceLinks.length > 0
            ? "Seen on the same browser or app install. People share devices with family and partners: treat this as a lead, not proof."
            : undefined
        }
      >
        {deviceLinks === null ? (
          <AdminCard>
            <AdminRow className="justify-center">
              <p className="text-ui text-pencil">Not available (run migration 012).</p>
            </AdminRow>
          </AdminCard>
        ) : deviceLinks.length === 0 ? (
          <AdminCard>
            <AdminRow className="justify-center">
              <p className="text-ui text-pencil">
                No other accounts have signed in on this account&apos;s browsers or devices.
              </p>
            </AdminRow>
          </AdminCard>
        ) : (
          <AdminCard as="ul">
            {deviceLinks.map((link) => (
              <li key={link.userId}>
                <Link
                  href={`/admin/users/${link.userId}`}
                  className="flex min-h-14 items-center gap-3 px-4 py-3 transition-colors duration-160 ease-out hover:bg-paper/70 focus-visible:-outline-offset-2"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-ui-lg font-medium text-ink">
                      {link.username ? `@${link.username}` : "Account without a profile"}
                    </span>
                    <span className="text-ui-sm text-pencil">
                      {link.sharedDevices === 1 ? "1 shared device" : `${link.sharedDevices} shared devices`}
                      {link.lastSeenAt ? ` · last seen ${when(link.lastSeenAt)}` : ""}
                    </span>
                  </span>
                  <IconChevronRight size={18} stroke={1.5} className="shrink-0 text-pencil" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </AdminCard>
        )}
      </AdminSection>

      {canAct ? (
        <ModerationActions
          subject={{ id: p.id, username: p.username }}
          currentStatus={p.status}
        />
      ) : (
        <p className="mx-1 text-ui text-pencil">
          {isSelf ? "This is your account." : "Only admins can act on staff accounts."}
        </p>
      )}
    </div>
  );
}

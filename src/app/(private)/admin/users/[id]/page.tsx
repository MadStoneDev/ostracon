import Link from "next/link";
import { notFound } from "next/navigation";
import { IconArrowLeft } from "@tabler/icons-react";
import { requireAdminContext } from "@/utils/admin";
import { loadUserHistory } from "@/lib/admin/context";
import UserHistoryPanel from "@/components/admin/user-history-panel";
import ModerationActions from "@/components/admin/moderation-actions";
import RemoveContentButton from "@/components/admin/remove-content-button";
import { SUBSCRIBER_STATE_LABELS } from "@/lib/admin/subscriber-state";
import { accountsOnSameDevice } from "@/lib/server/device-links";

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
    <div className="grid gap-4 min-w-0 pb-40 md:pb-0">
      <Link
        href="/admin/users"
        className="inline-flex items-center gap-1 text-sm font-semibold text-primary w-fit py-2"
      >
        <IconArrowLeft size={16} /> Users
      </Link>

      <UserHistoryPanel history={history} showEmail linkToUser={false} />

      <section className="grid gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wide opacity-60">Ostracon+</h2>
        {history.subscription ? (
          <p className="text-sm">
            {SUBSCRIBER_STATE_LABELS[history.subscription.state]}
            {history.subscription.packageName ? ` · ${history.subscription.packageName}` : ""}
            {history.subscription.periodEnd
              ? ` · period ends ${when(history.subscription.periodEnd)}`
              : ""}
          </p>
        ) : (
          <p className="text-sm opacity-60">Not a subscriber.</p>
        )}
      </section>

      <section className="grid gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wide opacity-60">Recent posts</h2>
          <Link href={`/profile/${p.username}`} className="text-xs text-primary underline">
            Open profile
          </Link>
        </div>
        {history.recentPosts.length === 0 ? (
          <p className="text-sm opacity-60">No published posts.</p>
        ) : (
          <ul className="grid gap-1.5">
            {history.recentPosts.map((post) => (
              <li
                key={post.id}
                className="flex items-start gap-2 px-3 py-2 rounded-lg bg-neutral-100 dark:bg-neutral-800/60"
              >
                <Link href={`/post/${post.id}`} className="flex-1 min-w-0 text-sm">
                  <div className="text-xs opacity-60">
                    {when(post.createdAt)}
                    {post.anonymous && " · posted anonymously"}
                    {post.removed && " · removed"}
                  </div>
                  {post.title && <div className="font-semibold truncate">{post.title}</div>}
                  <div className="line-clamp-2 break-words opacity-80">{post.snippet}</div>
                </Link>
                {canAct && !post.removed && <RemoveContentButton type="post" id={post.id} />}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Staff only, never shown to users (migration 012). */}
      <section className="grid gap-2" aria-labelledby="device-links">
        <h2 id="device-links" className="text-xs font-bold uppercase tracking-wide opacity-60">
          Accounts on this device
        </h2>
        {deviceLinks === null ? (
          <p className="text-sm opacity-60">Not available (run migration 012).</p>
        ) : deviceLinks.length === 0 ? (
          <p className="text-sm opacity-60">No other accounts have signed in on this account&apos;s browsers or devices.</p>
        ) : (
          <>
            <ul className="grid gap-1.5">
              {deviceLinks.map((link) => (
                <li key={link.userId}>
                  <Link
                    href={`/admin/users/${link.userId}`}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-neutral-100 dark:bg-neutral-800/60 text-sm hover:underline"
                  >
                    <span className="font-semibold truncate">
                      {link.username ? `@${link.username}` : "Account without a profile"}
                    </span>
                    <span className="text-xs opacity-60 shrink-0">
                      {link.sharedDevices === 1 ? "1 shared device" : `${link.sharedDevices} shared devices`}
                      {link.lastSeenAt ? ` · last seen ${when(link.lastSeenAt)}` : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="text-xs opacity-60">
              Seen on the same browser or app install. People share devices with family and partners: treat this as
              a lead, not proof.
            </p>
          </>
        )}
      </section>

      {canAct ? (
        <ModerationActions
          subject={{ id: p.id, username: p.username }}
          currentStatus={p.status}
        />
      ) : (
        <p className="text-sm opacity-60">
          {isSelf ? "This is your account." : "Only admins can act on staff accounts."}
        </p>
      )}
    </div>
  );
}

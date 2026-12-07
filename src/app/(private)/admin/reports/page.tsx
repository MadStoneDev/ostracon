import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import {
  IconFlag3,
  IconAlertTriangle,
  IconUserX,
  IconMessageReport,
  IconPhoto,
  IconMessageOff,
} from "@tabler/icons-react";
import { MESSAGE_REPORT_REASONS } from "@/lib/messages/message-rules";
import { isTopPriorityFlagReason, postFlagReasonLabel } from "@/lib/reports";
import { htmlToPlainText } from "@/lib/content-safety";
import ReportActions from "@/components/admin/report-actions";
import IssueAgeWarningButton from "@/components/admin/issue-age-warning-button";

type MessageInfo = {
  conversationId: string;
  messageId: string | null;
  content: string | null;
  type: string | null;
  mediaUrl: string | null;
  sentAt: string | null;
  source: string;
  riskLevel: string;
  reporter: { id: string | null; username: string | null };
  reported: { id: string | null; username: string | null };
};

type BlockedAttempt = {
  id: string;
  category: "threat" | "slur";
  /** null once purged (after 90 days, migration 005). */
  content: string | null;
  conversation_id: string | null;
  self_harm: boolean;
  created_at: string;
};

type BlockedInfo = {
  senderId: string;
  username: string | null;
  openCount: number;
  peakInWindow: number;
  attempts: BlockedAttempt[];
};

type ImageInfo = {
  removable: boolean;
  url: string;
  riskLevel: string;
  automatic: boolean;
  uploader: { id: string | null; username: string | null };
};

type ProfileRef = { username: string } | { username: string }[] | null;

function usernameOf(p: ProfileRef): string | null {
  if (!p) return null;
  return Array.isArray(p) ? (p[0]?.username ?? null) : p.username;
}

function messageReasonLabel(reason: string): string {
  return MESSAGE_REPORT_REASONS.find((r) => r.value === reason)?.label ?? reason;
}

export default async function AdminReports() {
  const supabase = await createClient();

  const [
    { data: autoFlags },
    { data: postFlags },
    { data: userReports },
    { data: messageReports },
    { data: imageFlags },
    { data: repeatBlocked, error: repeatBlockedError },
  ] = await Promise.all([
    supabase
      .from("posts_moderation")
      .select(
        `id, post_id, comment_id, reason, risk_level, status, created_at, reported_by,
         comment:fragment_comments!posts_moderation_comment_id_fkey(content)`,
      )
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
    supabase
      .from("message_reports")
      .select(
        `id, message_id, conversation_id, source, reason, details,
         message_content, message_type, media_url, message_created_at,
         risk_level, created_at, reporter_id, reported_user_id,
         reporter:profiles!message_reports_reporter_id_fkey(username),
         reported:profiles!message_reports_reported_user_id_fkey(username)`,
      )
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("images_moderation")
      .select(
        `id, image_url, uploaded_by, reported_by, reason, risk_level, created_at,
         uploader:profiles!images_moderation_uploaded_by_fkey(username)`,
      )
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(100),
    // Senders with 3+ blocked DMs in 24 hours (migration 004).
    supabase.rpc("get_repeat_blocked_dm_senders"),
  ]);
  if (repeatBlockedError) {
    console.error("[admin] repeat blocked DM senders:", repeatBlockedError);
  }
  const r2Base = (process.env.NEXT_PUBLIC_R2_PUBLIC_URL ?? "").replace(/\/+$/, "");

  const rows = [
    ...(autoFlags ?? []).map((r) => {
      // Self-harm language in a post or comment (migration 005): critical,
      // top of the queue. The comment's text is shown when there is one.
      const isSelfHarm = r.reason === "self_harm";
      const comment = (Array.isArray(r.comment) ? r.comment[0] : r.comment) as
        | { content: string }
        | null;
      return {
      key: `auto-${r.id}`,
      id: r.id,
      kind: "auto" as const,
      title: isSelfHarm
        ? `Self-harm language in a ${r.comment_id ? "comment" : "post"} · top priority`
        : `Auto-flag · risk ${r.risk_level}`,
      targetHref: `/post/${r.post_id}`,
      targetLabel: `post ${r.post_id.slice(0, 8)}`,
      reason: isSelfHarm
        ? "Published as written. The author was shown crisis resources."
        : r.reason,
      detail: (comment?.content
        ? `Comment: ${htmlToPlainText(comment.content)}`
        : null) as string | null,
      createdAt: r.created_at,
      postId: r.post_id as string | undefined,
      underage: false,
      priority: isSelfHarm || r.risk_level === "critical",
      reportedUserId: undefined as string | undefined,
      message: undefined as MessageInfo | undefined,
      image: undefined as ImageInfo | undefined,
      blocks: undefined as BlockedInfo | undefined,
      };
    }),
    ...(postFlags ?? []).map((r) => ({
      key: `postflag-${r.id}`,
      id: r.id,
      kind: "post" as const,
      // "Worried about this person" and self-harm reports go to the top.
      title:
        r.reason === "worried"
          ? "Someone is worried about this person · top priority"
          : r.reason === "self_harm"
            ? "Post reported as self-harm · top priority"
            : "Post reported",
      targetHref: `/post/${r.fragment_id}`,
      targetLabel: `post ${r.fragment_id.slice(0, 8)}`,
      reason: postFlagReasonLabel(r.reason),
      detail: r.details,
      createdAt: r.created_at,
      postId: r.fragment_id as string | undefined,
      underage: false,
      priority: isTopPriorityFlagReason(r.reason),
      reportedUserId: undefined as string | undefined,
      message: undefined as MessageInfo | undefined,
      image: undefined as ImageInfo | undefined,
      blocks: undefined as BlockedInfo | undefined,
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
        priority: false,
        reportedUserId: r.reported_user_id,
        message: undefined as MessageInfo | undefined,
        image: undefined as ImageInfo | undefined,
        blocks: undefined as BlockedInfo | undefined,
      };
    }),
    ...(messageReports ?? []).map((r) => {
      const reporterName = usernameOf(r.reporter as ProfileRef);
      const reportedName = usernameOf(r.reported as ProfileRef);
      const isAuto = r.source === "auto";
      // Self-harm (auto-flagged at 'critical', or reported as self-harm)
      // goes to the top of the queue.
      const isSelfHarm = r.reason === "self_harm";
      return {
        key: `message-${r.id}`,
        id: r.id as string,
        kind: "message" as const,
        title: isSelfHarm
          ? isAuto
            ? "Self-harm language in a DM · top priority"
            : "Message reported as self-harm · top priority"
          : isAuto
            ? `DM auto-flag · risk ${r.risk_level}`
            : `Message reported · risk ${r.risk_level}`,
        targetHref: `/admin/users?q=${r.reported_user_id ?? ""}`,
        targetLabel: reportedName
          ? `@${reportedName}`
          : `user ${(r.reported_user_id ?? "deleted").slice(0, 8)}`,
        reason: messageReasonLabel(r.reason),
        detail: r.details as string | null,
        createdAt: r.created_at as string | null,
        postId: undefined as string | undefined,
        underage: r.reason === "underage",
        priority: isSelfHarm || r.risk_level === "critical",
        reportedUserId: (r.reported_user_id ?? undefined) as string | undefined,
        message: {
          conversationId: r.conversation_id,
          messageId: r.message_id,
          content: r.message_content,
          type: r.message_type,
          mediaUrl: r.media_url,
          sentAt: r.message_created_at,
          source: r.source,
          riskLevel: r.risk_level,
          reporter: { id: r.reporter_id, username: reporterName },
          reported: { id: r.reported_user_id, username: reportedName },
        } as MessageInfo | undefined,
        image: undefined as ImageInfo | undefined,
        blocks: undefined as BlockedInfo | undefined,
      };
    }),
    ...(imageFlags ?? []).map((r) => {
      const uploaderName = usernameOf(r.uploader as ProfileRef);
      const automatic = !r.reported_by;
      return {
        key: `image-${r.id}`,
        id: r.id as string,
        kind: "image" as const,
        title: automatic
          ? `Image auto-flag · risk ${r.risk_level}`
          : `Image reported · risk ${r.risk_level}`,
        targetHref: r.uploaded_by
          ? `/admin/users?q=${r.uploaded_by}`
          : (r.image_url as string),
        targetLabel: uploaderName
          ? `@${uploaderName}`
          : r.uploaded_by
            ? `user ${(r.uploaded_by as string).slice(0, 8)}`
            : "open image",
        reason: r.reason as string,
        detail: null as string | null,
        createdAt: r.created_at as string | null,
        postId: undefined as string | undefined,
        underage: false,
        priority: r.risk_level === "critical",
        reportedUserId: (r.uploaded_by ?? undefined) as string | undefined,
        message: undefined as MessageInfo | undefined,
        image: {
          removable:
            !!r2Base && (r.image_url as string).startsWith(`${r2Base}/`),
          url: r.image_url,
          riskLevel: r.risk_level,
          automatic,
          uploader: { id: r.uploaded_by, username: uploaderName },
        } as ImageInfo | undefined,
        blocks: undefined as BlockedInfo | undefined,
      };
    }),
    ...((repeatBlocked ?? []) as {
      sender_id: string;
      username: string | null;
      open_count: number;
      peak_in_window: number;
      first_at: string;
      last_at: string;
      attempts: BlockedAttempt[];
    }[]).map((r) => {
      const threats = r.attempts.filter((a) => a.category === "threat").length;
      return {
        key: `dmblocks-${r.sender_id}`,
        id: r.sender_id,
        kind: "dm_blocks" as const,
        title: `Repeated blocked DMs · ${r.peak_in_window} in 24 hours`,
        targetHref: `/admin/users?q=${r.sender_id}`,
        targetLabel: r.username
          ? `@${r.username}`
          : `user ${r.sender_id.slice(0, 8)}`,
        reason: [
          threats > 0 ? `${threats} threat${threats === 1 ? "" : "s"}` : null,
          r.open_count - threats > 0
            ? `${r.open_count - threats} slur${r.open_count - threats === 1 ? "" : "s"}`
            : null,
        ]
          .filter(Boolean)
          .join(", ") + " not sent",
        detail: null as string | null,
        createdAt: r.last_at as string | null,
        postId: undefined as string | undefined,
        underage: false,
        // Threats go to the top with self-harm.
        priority: threats > 0,
        reportedUserId: r.sender_id as string | undefined,
        message: undefined as MessageInfo | undefined,
        image: undefined as ImageInfo | undefined,
        blocks: {
          senderId: r.sender_id,
          username: r.username,
          openCount: r.open_count,
          peakInWindow: r.peak_in_window,
          attempts: r.attempts,
        } as BlockedInfo | undefined,
      };
    }),
  ].sort(
    (a, b) =>
      // Top priority first, then newest first.
      Number(b.priority) - Number(a.priority) ||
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
                row.priority
                  ? "border-rose-600 bg-rose-500/10 hover:border-rose-700 border-2"
                  : row.underage
                    ? "border-rose-500/60 bg-rose-500/5 hover:border-rose-500"
                    : "border-neutral-200 dark:border-neutral-800 hover:border-primary/40"
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`p-2 rounded-md flex-shrink-0 ${
                    row.kind === "auto"
                      ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                      : row.kind === "message"
                        ? "bg-sky-500/10 text-sky-600 dark:text-sky-400"
                        : row.kind === "dm_blocks"
                        ? "bg-orange-500/10 text-orange-600 dark:text-orange-400"
                        : row.kind === "image"
                        ? "bg-violet-500/10 text-violet-600 dark:text-violet-400"
                        : row.kind === "user"
                        ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                        : "bg-primary/10 text-primary"
                  }`}
                >
                  {row.kind === "auto" ? (
                    <IconAlertTriangle size={16} />
                  ) : row.kind === "message" ? (
                    <IconMessageReport size={16} />
                  ) : row.kind === "dm_blocks" ? (
                    <IconMessageOff size={16} />
                  ) : row.kind === "image" ? (
                    <IconPhoto size={16} />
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
                  {row.message && <ReportedMessage info={row.message} />}
                  {row.image && <ReportedImage info={row.image} />}
                  {row.blocks && <BlockedMessages info={row.blocks} />}
                  <ReportActions
                    kind={row.kind}
                    id={row.id}
                    postId={row.postId}
                    canRemoveImage={row.image?.removable}
                  />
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

function BlockedMessages({ info }: { info: BlockedInfo }) {
  return (
    <div className="mt-2 grid gap-2 text-xs">
      <p className="opacity-70">
        {info.openCount} blocked message{info.openCount === 1 ? "" : "s"} not yet
        reviewed. Resolve marks them all reviewed; they stay on record.
      </p>
      <ul className="grid gap-1.5">
        {info.attempts.slice(0, 10).map((a) => (
          <li
            key={a.id}
            className="px-3 py-2 rounded-md bg-neutral-100 dark:bg-neutral-800"
          >
            <div className="flex items-center gap-2 opacity-60 mb-0.5">
              <span className="font-semibold uppercase tracking-wide">
                {a.category}
              </span>
              {a.self_harm && <span>· self-harm language</span>}
              <span className="ml-auto">
                {new Date(a.created_at).toLocaleString(undefined, {
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </span>
            </div>
            {a.content === null ? (
              <p className="text-sm italic opacity-60">
                Text deleted after 90 days
              </p>
            ) : (
              <p className="text-sm whitespace-pre-wrap break-words">{a.content}</p>
            )}
            {a.conversation_id && (
              <p className="mt-0.5 font-mono opacity-50 break-all">
                {a.conversation_id}
              </p>
            )}
          </li>
        ))}
      </ul>
      {info.attempts.length > 10 && (
        <p className="opacity-60">and {info.attempts.length - 10} more</p>
      )}
    </div>
  );
}

function ReportedImage({ info }: { info: ImageInfo }) {
  return (
    <div className="mt-2 flex items-start gap-3 text-xs">
      <a
        href={info.url}
        target="_blank"
        rel="noopener noreferrer"
        className="block flex-shrink-0"
      >
        {/* Blurred: flagged images can be explicit. Open to view. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={info.url}
          alt="Flagged image (blurred)"
          className="w-24 h-24 object-cover rounded-md blur-md hover:blur-none transition"
          loading="lazy"
        />
      </a>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="opacity-60">Uploader</dt>
        <dd>
          {info.uploader.id ? (
            <Link
              href={`/admin/users?q=${info.uploader.id}`}
              className="font-mono text-primary hover:underline"
            >
              {info.uploader.username
                ? `@${info.uploader.username}`
                : info.uploader.id.slice(0, 8)}
            </Link>
          ) : (
            <span className="opacity-60">unknown</span>
          )}
        </dd>
        <dt className="opacity-60">Source</dt>
        <dd>{info.automatic ? "Sightengine (automatic)" : "User report"}</dd>
        <dt className="opacity-60">Image</dt>
        <dd className="break-all">
          <a
            href={info.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary hover:underline"
          >
            open full size
          </a>
        </dd>
      </dl>
    </div>
  );
}

function ReportedMessage({ info }: { info: MessageInfo }) {
  const person = (p: MessageInfo["reporter"], fallback: string) =>
    p.id ? (
      <Link
        href={`/admin/users?q=${p.id}`}
        className="font-mono text-primary hover:underline"
      >
        {p.username ? `@${p.username}` : p.id.slice(0, 8)}
      </Link>
    ) : (
      <span className="opacity-60">{fallback}</span>
    );

  return (
    <div className="mt-2 grid gap-2 text-xs">
      <blockquote className="px-3 py-2 rounded-md bg-neutral-100 dark:bg-neutral-800 text-sm whitespace-pre-wrap break-words">
        {info.type && info.type !== "text" && (
          <div className="text-xs opacity-60 mb-1">
            {info.type} message
            {info.mediaUrl && (
              <>
                {" · "}
                <a
                  href={info.mediaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  open attachment
                </a>
              </>
            )}
          </div>
        )}
        {info.content || (
          <span className="opacity-60 italic">No text</span>
        )}
      </blockquote>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="opacity-60">Sender</dt>
        <dd>{person(info.reported, "deleted user")}</dd>
        <dt className="opacity-60">Reporter</dt>
        <dd>
          {info.source === "auto"
            ? <span className="opacity-60">Text moderation (automatic)</span>
            : person(info.reporter, "deleted user")}
        </dd>
        <dt className="opacity-60">Conversation</dt>
        <dd className="font-mono break-all">{info.conversationId}</dd>
        <dt className="opacity-60">Message</dt>
        <dd className="font-mono break-all">
          {info.messageId ?? "not stored (blocked or deleted)"}
          {info.sentAt && (
            <span className="font-sans opacity-60">
              {" · sent "}
              {new Date(info.sentAt).toLocaleString(undefined, {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
            </span>
          )}
        </dd>
      </dl>
    </div>
  );
}

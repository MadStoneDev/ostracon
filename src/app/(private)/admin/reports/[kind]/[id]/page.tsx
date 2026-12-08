/* eslint-disable @typescript-eslint/no-explicit-any -- rows from untyped Supabase queries */
import Link from "next/link";
import { notFound } from "next/navigation";
import { IconArrowLeft } from "@tabler/icons-react";
import { requireAdminContext } from "@/utils/admin";
import { loadQueueItem } from "@/lib/admin/queue";
import { isQueueKind } from "@/lib/admin/queue-policy";
import {
  loadCommentThread,
  loadConversationSnippet,
  loadPostContext,
  loadUserHistory,
  type ConversationLine,
  type PostContext,
  type ThreadComment,
} from "@/lib/admin/context";
import SlaTimer from "@/components/admin/sla-timer";
import ModerationActions from "@/components/admin/moderation-actions";
import UserHistoryPanel from "@/components/admin/user-history-panel";
import IssueAgeWarningButton from "@/components/admin/issue-age-warning-button";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function when(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

type BlockedAttempt = {
  id: string;
  category: string;
  content: string | null;
  conversation_id: string | null;
  self_harm: boolean;
  created_at: string;
};

export default async function QueueItemPage({
  params,
}: {
  params: Promise<{ kind: string; id: string }>;
}) {
  await requireAdminContext();
  const { kind, id } = await params;
  if (!isQueueKind(kind) || !UUID_RE.test(id)) notFound();

  const loaded = await loadQueueItem(kind, id);
  if (!loaded) notFound();
  const { item, open, resolvedAt } = loaded;
  const raw = item.raw as Record<string, any>;

  const isComment = item.content?.type === "comment";
  const [post, thread, conversation, history] = await Promise.all([
    item.postId ? loadPostContext(item.postId) : Promise.resolve(null),
    isComment && item.content ? loadCommentThread(item.content.id) : Promise.resolve([] as ThreadComment[]),
    item.conversationId
      ? loadConversationSnippet(
          item.conversationId,
          (raw.message_created_at as string | null) ?? (raw.created_at as string | null),
          (raw.message_id as string | null) ?? null,
        )
      : Promise.resolve([] as ConversationLine[]),
    item.subject.id ? loadUserHistory(item.subject.id) : Promise.resolve(null),
  ]);

  const r2Base = (process.env.NEXT_PUBLIC_R2_PUBLIC_URL ?? "").replace(/\/+$/, "");
  const canRemoveImage = !!item.imageUrl && !!r2Base && item.imageUrl.startsWith(`${r2Base}/`);

  // Remove content only while it's still up.
  const targetComment = thread.find((c) => c.isTarget);
  const removable =
    item.content &&
    !(item.content.type === "post" && post?.removed) &&
    !(item.content.type === "comment" && targetComment?.removed) &&
    !(item.content.type === "message" && conversation.find((m) => m.isTarget)?.deleted)
      ? item.content
      : null;

  const reporterDetails =
    (raw.details as string | null) ??
    (kind === "auto" && raw.admin_notes && raw.reported_by ? (raw.admin_notes as string) : null);

  return (
    <div className="grid gap-4 min-w-0 pb-40 md:pb-0">
      <Link
        href="/admin/reports"
        className="inline-flex items-center gap-1 text-sm font-semibold text-primary w-fit py-2"
      >
        <IconArrowLeft size={16} /> Queue
      </Link>

      <header className="grid gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="px-2 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wide bg-neutral-200/70 dark:bg-neutral-800">
            {item.label}
          </span>
          {item.top && (
            <span className="px-2 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wide bg-rose-600 text-white">
              Top priority
            </span>
          )}
          {open ? (
            <SlaTimer createdAt={item.createdAt} />
          ) : (
            <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              Resolved {when(resolvedAt)}
            </span>
          )}
        </div>
        <h1 className="text-xl font-bold">{item.title}</h1>
        {item.reason && <p className="text-sm opacity-80">{item.reason}</p>}
        <p className="text-xs opacity-60">Opened {when(item.createdAt)}</p>
      </header>

      {/* The content */}
      {kind === "message" && (
        <Section title="Message">
          <blockquote className="px-3 py-2 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-sm whitespace-pre-wrap break-words">
            {raw.message_type && raw.message_type !== "text" && (
              <div className="text-xs opacity-60 mb-1">
                {raw.message_type} message
                {raw.media_url && (
                  <>
                    {" · "}
                    <a href={raw.media_url} target="_blank" rel="noopener noreferrer" className="text-primary underline">
                      open attachment
                    </a>
                  </>
                )}
              </div>
            )}
            {raw.message_content || <span className="italic opacity-60">No text</span>}
          </blockquote>
          {!raw.message_id && (
            <p className="text-xs opacity-60">Not stored: the message was blocked or deleted.</p>
          )}
        </Section>
      )}

      {item.postId && post && !isComment && <PostBlock post={post} />}

      {isComment && (
        <Section title="Thread">
          {post && (
            <p className="text-xs opacity-70">
              On{" "}
              <Link href={`/post/${post.id}`} className="text-primary underline">
                {post.title || "a post"}
              </Link>{" "}
              by @{post.authorUsername ?? "unknown"}
              {post.anonymous && " (posted anonymously)"}
            </p>
          )}
          <ul className="grid gap-1.5">
            {thread.map((c) => (
              <li
                key={c.id}
                className={`px-3 py-2 rounded-lg text-sm break-words ${
                  c.isTarget ? "bg-rose-500/10 border border-rose-500/40" : "bg-neutral-100 dark:bg-neutral-800/60"
                }`}
              >
                <div className="text-xs opacity-60 mb-0.5">
                  {c.anonymousLabel ?? `@${c.username ?? "unknown"}`} · {when(c.createdAt)}
                  {c.removed && " · removed"}
                </div>
                {c.text || <span className="italic opacity-60">empty</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {conversation.length > 0 && (
        <Section title="Conversation (around the message)">
          <ul className="grid gap-1.5">
            {conversation.map((m) => (
              <li
                key={m.id}
                className={`px-3 py-2 rounded-lg text-sm break-words ${
                  m.isTarget ? "bg-rose-500/10 border border-rose-500/40" : "bg-neutral-100 dark:bg-neutral-800/60"
                }`}
              >
                <div className="text-xs opacity-60 mb-0.5">
                  @{m.username ?? "deleted user"} · {when(m.createdAt)}
                  {m.deleted && " · deleted"}
                </div>
                {m.text ?? <span className="italic opacity-60">{m.type ?? "attachment"}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {kind === "image" && item.imageUrl && (
        <Section title="Image">
          <a href={item.imageUrl} target="_blank" rel="noopener noreferrer" className="block w-fit">
            {/* Blurred: flagged images can be explicit. Open to view. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={item.imageUrl}
              alt="Flagged image (blurred)"
              className="w-48 h-48 object-cover rounded-lg blur-xl hover:blur-none active:blur-none transition"
            />
          </a>
          <p className="text-xs opacity-60">Tap and hold to unblur, or open full size.</p>
        </Section>
      )}

      {kind === "community" && (
        <Section title="Community">
          {raw.community_name ? (
            <p className="text-sm">
              <Link href={`/connect/${raw.community_name}`} className="text-primary font-semibold hover:underline">
                /connect/{raw.community_name as string}
              </Link>
              <span className="opacity-60"> · the subject above is who created it</span>
            </p>
          ) : (
            <p className="text-sm opacity-70">This community has been deleted.</p>
          )}
        </Section>
      )}

      {kind === "dm_blocks" && (
        <Section title="Blocked messages (not sent)">
          <ul className="grid gap-1.5">
            {((raw.attempts ?? []) as BlockedAttempt[]).slice(0, 20).map((a) => (
              <li key={a.id} className="px-3 py-2 rounded-lg bg-neutral-100 dark:bg-neutral-800/60 text-sm">
                <div className="text-xs opacity-60 mb-0.5">
                  <span className="font-semibold uppercase">{a.category}</span>
                  {a.self_harm && " · self-harm language"} · {when(a.created_at)}
                </div>
                {a.content === null ? (
                  <span className="italic opacity-60">Text deleted after 90 days</span>
                ) : (
                  <span className="whitespace-pre-wrap break-words">{a.content}</span>
                )}
              </li>
            ))}
          </ul>
          <p className="text-xs opacity-60">Resolve marks them all reviewed; they stay on record.</p>
        </Section>
      )}

      {/* Who raised it */}
      <Section title="Reporter">
        {item.reporter ? (
          <p className="text-sm">
            {item.reporter.id ? (
              <Link href={`/admin/users/${item.reporter.id}`} className="text-primary font-semibold hover:underline">
                @{item.reporter.username ?? item.reporter.id.slice(0, 8)}
              </Link>
            ) : (
              <span className="opacity-60">deleted user</span>
            )}
          </p>
        ) : (
          <p className="text-sm opacity-70">
            Automatic (
            {kind === "image"
              ? "image moderation"
              : kind === "dm_blocks"
                ? "DM safety check"
                : raw.reason === "self_harm"
                  ? "self-harm word list"
                  : "keyword list"}
            )
          </p>
        )}
        {reporterDetails && (
          <p className="text-sm px-3 py-2 rounded-lg bg-neutral-100 dark:bg-neutral-800/60 whitespace-pre-wrap break-words">
            {reporterDetails}
          </p>
        )}
      </Section>

      {/* History for the user */}
      {history && (
        <Section title="About the user">
          <UserHistoryPanel history={history} />
          {item.underage && item.subject.id && (
            <IssueAgeWarningButton userId={item.subject.id} reportId={item.id} />
          )}
        </Section>
      )}

      <ModerationActions
        item={{ kind, id }}
        open={open}
        subject={item.subject.id ? { id: item.subject.id, username: item.subject.username } : null}
        communityRules={
          post?.community && post.community.rules.length > 0
            ? { name: post.community.name, rules: post.community.rules, id: post.community.id }
            : null
        }
        content={removable}
        canRemoveImage={canRemoveImage}
        currentStatus={history?.profile.status}
        backHref="/admin/reports"
      />
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-2">
      <h2 className="text-xs font-bold uppercase tracking-wide opacity-60">{title}</h2>
      {children}
    </section>
  );
}

function PostBlock({ post }: { post: PostContext }) {
  return (
    <Section title="Post">
      <article className="px-3 py-3 rounded-lg bg-neutral-100 dark:bg-neutral-800/60 grid gap-1">
        <div className="text-xs opacity-60">
          @{post.authorUsername ?? "unknown"}
          {post.anonymous && " (posted anonymously: only staff see the author)"} · {when(post.createdAt)}
          {post.community ? ` · in ${post.community.name}` : ""}
          {post.visibility && post.visibility !== "public" ? ` · ${post.visibility}` : ""}
          {post.removed && " · removed"}
          {post.isDraft && " · draft"}
        </div>
        {post.contentWarning && (
          <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
            Content warning: {post.contentWarning}
          </p>
        )}
        {post.title && <h3 className="font-semibold">{post.title}</h3>}
        <p className="text-sm whitespace-pre-wrap break-words line-clamp-[12]">{post.text}</p>
        <Link href={`/post/${post.id}`} className="text-xs text-primary underline w-fit">
          Open post
        </Link>
      </article>
    </Section>
  );
}

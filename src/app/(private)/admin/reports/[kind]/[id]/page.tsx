/* eslint-disable @typescript-eslint/no-explicit-any -- rows from untyped Supabase queries */
import Link from "next/link";
import { notFound } from "next/navigation";
import { IconArrowLeft, IconCheck } from "@tabler/icons-react";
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
import { KindLabel, Pill } from "@/components/admin/admin-ui";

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
    <div className="flex min-w-0 flex-col gap-5">
      <header className="flex flex-col gap-2">
        <Link
          href="/admin/reports"
          className="press -ml-2 inline-flex min-h-tap w-fit items-center gap-1 rounded-pill px-2 text-ui font-medium text-coral-ink hover:bg-sheet"
        >
          <IconArrowLeft size={16} stroke={1.5} aria-hidden="true" /> Queue
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <KindLabel>{item.label}</KindLabel>
          {item.top && <Pill tone="urgent">Top priority</Pill>}
          {open ? (
            <SlaTimer createdAt={item.createdAt} />
          ) : (
            <Pill tone="good" icon={<IconCheck stroke={1.5} aria-hidden="true" />}>
              Resolved {when(resolvedAt)}
            </Pill>
          )}
        </div>
        <h1 className="font-reading text-h1 font-medium">{item.title}</h1>
        {item.reason && <p className="text-ui-lg text-ink">{item.reason}</p>}
        <p className="text-ui-sm text-pencil">Opened {when(item.createdAt)}</p>
      </header>

      {/* The content */}
      {kind === "message" && (
        <Section title="Message">
          <blockquote className={`${quote} whitespace-pre-wrap`}>
            {raw.message_type && raw.message_type !== "text" && (
              <div className="mb-1 font-sans text-ui-sm text-pencil">
                {raw.message_type} message
                {raw.media_url && (
                  <>
                    {" · "}
                    <a href={raw.media_url} target="_blank" rel="noopener noreferrer" className={link}>
                      open attachment
                    </a>
                  </>
                )}
              </div>
            )}
            {raw.message_content || <span className="italic text-pencil">No text</span>}
          </blockquote>
          {!raw.message_id && (
            <p className="text-ui-sm text-pencil">Not stored: the message was blocked or deleted.</p>
          )}
        </Section>
      )}

      {item.postId && post && !isComment && <PostBlock post={post} />}

      {isComment && (
        <Section title="Thread">
          {post && (
            <p className="text-ui-sm text-pencil">
              On{" "}
              <Link href={`/post/${post.id}`} className={link}>
                {post.title || "a post"}
              </Link>{" "}
              by @{post.authorUsername ?? "unknown"}
              {post.anonymous && " (posted anonymously)"}
            </p>
          )}
          <ul className="flex flex-col gap-1.5">
            {thread.map((c) => (
              <li
                key={c.id}
                className={`${line} ${c.isTarget ? lineTarget : lineOther}`}
                aria-current={c.isTarget ? "true" : undefined}
              >
                <div className={lineMeta}>
                  {c.isTarget && <span className="font-semibold text-coral-ink">Reported · </span>}
                  {c.anonymousLabel ?? `@${c.username ?? "unknown"}`} · {when(c.createdAt)}
                  {c.removed && " · removed"}
                </div>
                {c.text || <span className="italic text-pencil">empty</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {conversation.length > 0 && (
        <Section title="Conversation (around the message)">
          <ul className="flex flex-col gap-1.5">
            {conversation.map((m) => (
              <li
                key={m.id}
                className={`${line} ${m.isTarget ? lineTarget : lineOther}`}
                aria-current={m.isTarget ? "true" : undefined}
              >
                <div className={lineMeta}>
                  {m.isTarget && <span className="font-semibold text-coral-ink">Reported · </span>}
                  @{m.username ?? "deleted user"} · {when(m.createdAt)}
                  {m.deleted && " · deleted"}
                </div>
                {m.text ?? <span className="italic text-pencil">{m.type ?? "attachment"}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {kind === "image" && item.imageUrl && (
        <Section title="Image">
          <a href={item.imageUrl} target="_blank" rel="noopener noreferrer" className="block w-fit rounded-cover">
            {/* Blurred: flagged images can be explicit. Open to view. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={item.imageUrl}
              alt="Flagged image (blurred)"
              className="size-48 rounded-cover object-cover blur-xl transition-[filter] duration-240 ease-out hover:blur-none active:blur-none motion-reduce:transition-none"
            />
          </a>
          <p className="text-ui-sm text-pencil">Tap and hold to unblur, or open full size.</p>
        </Section>
      )}

      {kind === "community" && (
        <Section title="Community">
          {raw.community_name ? (
            <p className="text-ui-lg">
              <Link href={`/connect/${raw.community_name}`} className={link}>
                /connect/{raw.community_name as string}
              </Link>
              <span className="text-pencil"> · the subject above is who created it</span>
            </p>
          ) : (
            <p className="text-ui-lg text-pencil">This community has been deleted.</p>
          )}
        </Section>
      )}

      {kind === "dm_blocks" && (
        <Section title="Blocked messages (not sent)">
          <ul className="flex flex-col gap-1.5">
            {((raw.attempts ?? []) as BlockedAttempt[]).slice(0, 20).map((a) => (
              <li key={a.id} className={`${line} ${lineOther}`}>
                <div className={lineMeta}>
                  <span className="font-semibold uppercase text-ink">{a.category}</span>
                  {a.self_harm && " · self-harm language"} · {when(a.created_at)}
                </div>
                {a.content === null ? (
                  <span className="italic text-pencil">Text deleted after 90 days</span>
                ) : (
                  <span className="whitespace-pre-wrap break-words">{a.content}</span>
                )}
              </li>
            ))}
          </ul>
          <p className="text-ui-sm text-pencil">Resolve marks them all reviewed; they stay on record.</p>
        </Section>
      )}

      {/* Who raised it */}
      <Section title="Reporter">
        {item.reporter ? (
          <p className="text-ui-lg">
            {item.reporter.id ? (
              <Link href={`/admin/users/${item.reporter.id}`} className={link}>
                @{item.reporter.username ?? item.reporter.id.slice(0, 8)}
              </Link>
            ) : (
              <span className="text-pencil">deleted user</span>
            )}
          </p>
        ) : (
          <p className="text-ui-lg text-pencil">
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
          <p className={`${quote} whitespace-pre-wrap`}>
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

// Shared looks: quoted content in the reading face, context lines, links.
const quote = "rounded-card border border-rule bg-sheet px-4 py-3 font-reading text-body-sm text-ink break-words";
const line = "rounded-field px-3 py-2 text-ui-lg break-words";
const lineOther = "bg-sheet border border-rule";
const lineTarget = "bg-sheet border-2 border-coral-ink";
const lineMeta = "mb-0.5 text-ui-xs text-pencil";
const link = "font-medium text-coral-ink underline-offset-2 hover:underline";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h2 className="mx-1 text-label uppercase text-pencil">{title}</h2>
      {children}
    </section>
  );
}

function PostBlock({ post }: { post: PostContext }) {
  return (
    <Section title="Post">
      <article className="flex flex-col gap-1.5 rounded-card border border-rule bg-sheet p-4">
        <div className="text-ui-sm text-pencil">
          @{post.authorUsername ?? "unknown"}
          {post.anonymous && " (posted anonymously: only staff see the author)"} · {when(post.createdAt)}
          {post.community ? ` · in ${post.community.name}` : ""}
          {post.visibility && post.visibility !== "public" ? ` · ${post.visibility}` : ""}
          {post.removed && " · removed"}
          {post.isDraft && " · draft"}
        </div>
        {post.contentWarning && (
          <p className="w-fit rounded-pill bg-amber-tint px-2.5 py-0.5 text-ui-sm font-semibold text-amber-ink">
            Content warning: {post.contentWarning}
          </p>
        )}
        {post.title && <h3 className="font-reading text-title font-medium">{post.title}</h3>}
        <p className="line-clamp-[12] whitespace-pre-wrap break-words font-reading text-body-sm">{post.text}</p>
        <Link href={`/post/${post.id}`} className={`${link} tap-extend w-fit text-ui`}>
          Open post
        </Link>
      </article>
    </Section>
  );
}

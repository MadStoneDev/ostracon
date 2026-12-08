import Link from "next/link";
import { notFound } from "next/navigation";
import {
  IconAlertTriangle,
  IconBook2,
  IconCircleCheck,
  IconCircle,
  IconEye,
  IconPencil,
} from "@tabler/icons-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import { getStoryView, isHiddenNsfwStory } from "@/lib/server/stories";
import { STORY_STATUS_LABELS } from "@/lib/story-rules";
import StoryCover from "@/components/story/story-cover";
import FollowStoryButton from "@/components/story/follow-story-button";
import NsfwStoryNotice from "@/components/story/nsfw-story-notice";

type PageProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: PageProps) {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("stories").select("title").eq("id", id).maybeSingle();
  return { title: `${data?.title ?? "Story"} · Ostracon` };
}

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(n);
}

/** A story's contents page: cover, details, chapters and your place. */
export default async function StoryPage({ params }: PageProps) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const view = await getStoryView(supabase as unknown as SupabaseClient, user?.id ?? null, id);
  if (!view) {
    if (await isHiddenNsfwStory(id)) return <NsfwStoryNotice />;
    notFound();
  }

  const { story, author, community, isOwner, readerChapters, resume } = view;
  const read = new Set(view.progress.readChapterIds);
  const list = isOwner ? view.chapters : readerChapters;
  const numbers = new Map(readerChapters.map((c) => [c.id, c.number]));
  const reads = Number(story.read_count ?? 0);

  return (
    <article className="pb-[70px] max-w-2xl w-full mx-auto grid gap-8">
      <header className="grid gap-5 sm:grid-cols-[auto_1fr] sm:items-end">
        <StoryCover
          title={story.title}
          coverUrl={story.cover_url}
          author={author ? `@${author.username}` : null}
          size="lg"
          className="mx-auto sm:mx-0"
        />
        <div className="grid gap-3 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider">
            <span className="text-primary">Story</span>
            <span className="opacity-40">·</span>
            <span className="opacity-70">{STORY_STATUS_LABELS[story.status]}</span>
            {story.is_nsfw && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400">
                NSFW
              </span>
            )}
          </div>
          <h1 className="font-serif text-3xl md:text-4xl font-semibold leading-tight break-words">
            {story.title}
          </h1>
          <p className="text-sm opacity-80">
            by{" "}
            {author ? (
              <Link href={`/profile/${author.username}`} className="font-semibold hover:underline">
                @{author.username}
              </Link>
            ) : (
              "someone"
            )}
            {community && (
              <>
                {" "}
                in{" "}
                <Link href={`/connect/${community.name}`} className="font-semibold hover:underline">
                  {community.display_name || community.name}
                </Link>
              </>
            )}
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs opacity-70">
            <span className="inline-flex items-center gap-1">
              <IconBook2 size={14} stroke={1.5} />
              {readerChapters.length} {readerChapters.length === 1 ? "chapter" : "chapters"}
            </span>
            <span className="inline-flex items-center gap-1">
              <IconEye size={14} stroke={1.5} />
              {formatCount(reads)} {reads === 1 ? "read" : "reads"}
            </span>
          </div>
        </div>
      </header>

      {story.content_warning && (
        <p className="flex items-start gap-2 text-sm p-3 rounded-2xl bg-amber-500/10 text-amber-800 dark:text-amber-300">
          <IconAlertTriangle size={18} stroke={1.5} className="shrink-0 mt-0.5" />
          <span>
            <span className="font-semibold">Content warning:</span> {story.content_warning}
          </span>
        </p>
      )}

      {story.blurb && (
        <p className="font-serif text-lg leading-relaxed whitespace-pre-line">{story.blurb}</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {resume && (
          <Link
            href={`/story/${story.id}/${resume.chapterId}`}
            className="inline-flex items-center h-11 px-6 rounded-full bg-primary text-light font-semibold"
          >
            {resume.started ? `Continue: chapter ${resume.number}` : "Start reading"}
          </Link>
        )}
        {!isOwner && user && (
          <FollowStoryButton storyId={story.id} initialFollowing={view.following} />
        )}
        {isOwner && (
          <Link
            href={`/story/${story.id}/edit`}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full border border-neutral-300 dark:border-neutral-700 text-sm font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <IconPencil size={16} stroke={1.5} />
            Edit story and chapters
          </Link>
        )}
      </div>

      <section className="grid gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider opacity-60">Contents</h2>
        {list.length === 0 ? (
          <p className="text-sm opacity-60">
            {isOwner ? "No chapters yet. Add the first from Edit." : "No chapters yet."}
          </p>
        ) : (
          <ol className="grid divide-y divide-neutral-200 dark:divide-neutral-800 border-y border-neutral-200 dark:border-neutral-800">
            {list.map((c) => {
              const number = numbers.get(c.id);
              const isRead = read.has(c.id);
              const label = c.title || (number ? `Chapter ${number}` : "Untitled chapter");
              const row = (
                <>
                  <span className="w-8 shrink-0 text-sm tabular-nums opacity-60">{number ?? "–"}</span>
                  <span className={`min-w-0 flex-1 truncate ${isRead ? "opacity-60" : "font-medium"}`}>
                    {label}
                  </span>
                  {number === undefined ? (
                    <span className="text-xs opacity-60 shrink-0">
                      {c.deleted_at ? "Removed" : c.is_draft ? "Draft" : "Scheduled"}
                    </span>
                  ) : user && !isOwner ? (
                    isRead ? (
                      <IconCircleCheck size={18} stroke={1.5} className="shrink-0 text-primary" aria-label="Read" />
                    ) : (
                      <IconCircle size={18} stroke={1.5} className="shrink-0 opacity-30" aria-label="Unread" />
                    )
                  ) : null}
                </>
              );
              return (
                <li key={c.id}>
                  {number !== undefined ? (
                    <Link
                      href={`/story/${story.id}/${c.id}`}
                      className="flex items-center gap-3 min-h-[52px] px-1 hover:bg-neutral-50 dark:hover:bg-neutral-900/50"
                    >
                      {row}
                    </Link>
                  ) : (
                    <Link
                      href={`/post/${c.id}/edit`}
                      className="flex items-center gap-3 min-h-[52px] px-1 hover:bg-neutral-50 dark:hover:bg-neutral-900/50"
                    >
                      {row}
                    </Link>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </article>
  );
}

import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  IconAlertTriangle,
  IconChevronLeft,
  IconChevronRight,
  IconList,
  IconMessage,
} from "@tabler/icons-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import { getStoryView, isHiddenNsfwStory } from "@/lib/server/stories";
import { findChapter, READ_THRESHOLD } from "@/lib/story-rules";
import { readingTimeMinutes } from "@/utils/reading";
import ChapterReader from "@/components/story/chapter-reader";
import FollowStoryButton from "@/components/story/follow-story-button";
import NsfwStoryNotice from "@/components/story/nsfw-story-notice";

type PageProps = { params: Promise<{ id: string; chapter: string }> };

export async function generateMetadata({ params }: PageProps) {
  const { id, chapter } = await params;
  const supabase = await createClient();
  const [{ data: story }, { data: post }] = await Promise.all([
    supabase.from("stories").select("title").eq("id", id).maybeSingle(),
    /^[0-9a-f-]{36}$/i.test(chapter)
      ? supabase.from("fragments").select("title").eq("id", chapter).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const parts = [post?.title, story?.title, "Ostracon"].filter(Boolean);
  return { title: parts.join(" · ") };
}

/** The chapter reader: clean text, previous/next, progress, resume. */
export default async function ChapterPage({ params }: PageProps) {
  const { id, chapter: segment } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const client = supabase as unknown as SupabaseClient;
  const view = await getStoryView(client, user?.id ?? null, id);
  if (!view) {
    if (await isHiddenNsfwStory(id)) return <NsfwStoryNotice />;
    notFound();
  }

  const chapters = view.readerChapters;
  const current = findChapter(chapters, segment);
  if (!current) {
    // The author opening a draft or scheduled chapter: edit it instead.
    if (view.isOwner && view.chapters.some((c) => c.id === segment)) {
      redirect(`/post/${segment}/edit`);
    }
    notFound();
  }

  const [{ data: post }, { count: commentCount }] = await Promise.all([
    supabase
      .from("fragments")
      .select("id, title, content, published_at, comments_open")
      .eq("id", current.id)
      .maybeSingle(),
    supabase
      .from("fragment_comments")
      .select("id", { count: "exact", head: true })
      .eq("fragment_id", current.id),
  ]);
  if (!post) notFound();

  const i = chapters.findIndex((c) => c.id === current.id);
  const prev = i > 0 ? chapters[i - 1] : null;
  const next = i < chapters.length - 1 ? chapters[i + 1] : null;
  const saved =
    view.progress.chapterId === current.id && view.progress.position < READ_THRESHOLD
      ? view.progress.position
      : 0;
  const minutes = readingTimeMinutes(post.content);
  const story = view.story;

  return (
    <article className="pb-[90px] max-w-[640px] w-full mx-auto">
      <ChapterNavTop storyId={story.id} title={story.title} number={current.number} total={chapters.length} />

      <header className="mt-8 mb-8 grid gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-primary">
          Chapter {current.number}
        </span>
        <h1 className="font-serif text-3xl md:text-4xl font-semibold leading-tight break-words">
          {post.title || `Chapter ${current.number}`}
        </h1>
        <p className="text-xs opacity-60">
          {view.author && (
            <>
              <Link href={`/profile/${view.author.username}`} className="hover:underline">
                @{view.author.username}
              </Link>
              {" · "}
            </>
          )}
          {minutes} min read
        </p>
        {story.content_warning && (
          <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
            <IconAlertTriangle size={14} stroke={1.5} />
            Content warning: {story.content_warning}
          </p>
        )}
      </header>

      <ChapterReader
        storyId={story.id}
        chapterId={current.id}
        content={post.content}
        number={current.number}
        total={chapters.length}
        initialPosition={saved}
        trackProgress={!!user}
      />

      <footer className="mt-12 grid gap-6">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Link
            href={`/post/${current.id}`}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full border border-neutral-300 dark:border-neutral-700 text-sm font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <IconMessage size={16} stroke={1.5} />
            {post.comments_open === false
              ? "Reactions"
              : `Reactions and comments${commentCount ? ` (${commentCount})` : ""}`}
          </Link>
          {!view.isOwner && user && !next && (
            <FollowStoryButton storyId={story.id} initialFollowing={view.following} />
          )}
        </div>

        <nav className="grid grid-cols-2 gap-2" aria-label="Chapters">
          {prev ? (
            <Link
              href={`/story/${story.id}/${prev.id}`}
              className="flex items-center gap-2 p-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 hover:border-primary/50 min-w-0"
            >
              <IconChevronLeft size={18} stroke={1.5} className="shrink-0 opacity-60" />
              <span className="min-w-0">
                <span className="block text-[11px] uppercase tracking-wider opacity-60">Previous</span>
                <span className="block text-sm font-medium truncate">
                  {prev.title || `Chapter ${prev.number}`}
                </span>
              </span>
            </Link>
          ) : (
            <span />
          )}
          {next ? (
            <Link
              href={`/story/${story.id}/${next.id}`}
              className="flex items-center justify-end gap-2 p-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 hover:border-primary/50 min-w-0 text-right"
            >
              <span className="min-w-0">
                <span className="block text-[11px] uppercase tracking-wider opacity-60">Next</span>
                <span className="block text-sm font-medium truncate">
                  {next.title || `Chapter ${next.number}`}
                </span>
              </span>
              <IconChevronRight size={18} stroke={1.5} className="shrink-0 opacity-60" />
            </Link>
          ) : (
            <Link
              href={`/story/${story.id}`}
              className="flex items-center justify-end gap-2 p-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 hover:border-primary/50 text-right"
            >
              <span>
                <span className="block text-[11px] uppercase tracking-wider opacity-60">
                  {story.status === "complete" ? "The end" : "You're up to date"}
                </span>
                <span className="block text-sm font-medium">Back to contents</span>
              </span>
              <IconList size={18} stroke={1.5} className="shrink-0 opacity-60" />
            </Link>
          )}
        </nav>
      </footer>
    </article>
  );
}

function ChapterNavTop({
  storyId,
  title,
  number,
  total,
}: {
  storyId: string;
  title: string;
  number: number;
  total: number;
}) {
  return (
    <div className="flex items-center justify-between gap-3 text-xs">
      <Link
        href={`/story/${storyId}`}
        className="inline-flex items-center gap-1.5 min-w-0 opacity-70 hover:opacity-100"
      >
        <IconList size={16} stroke={1.5} className="shrink-0" />
        <span className="truncate font-semibold">{title}</span>
      </Link>
      <span className="shrink-0 tabular-nums opacity-60">
        {number} of {total}
      </span>
    </div>
  );
}

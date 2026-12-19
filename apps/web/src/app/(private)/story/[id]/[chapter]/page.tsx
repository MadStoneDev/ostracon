import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { IconMessage } from "@tabler/icons-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import { getStoryView, isHiddenNsfwStory } from "@/lib/server/stories";
import {
  READ_THRESHOLD,
  chapterCommentsLabel,
  chapterEndLabel,
  chapterTitle,
  findChapter,
} from "@ostracon/shared/story-rules";
import { readingTimeMinutes } from "@ostracon/shared/reading";
import { readerStyleOf } from "@/lib/server/reader-style";
import { ReaderSurface } from "@/components/story/reader-style";
import ChapterReader from "@/components/story/chapter-reader";
import { SensitiveMark } from "@/components/feed/post/sensitive-mark";
import ChapterReactions from "@/components/story/chapter-reactions";
import { CwChip } from "@/components/ui/chip";
import { loadReactionSummaries, placeholderReactionSummary } from "@/lib/reaction-summaries";
import FollowStoryButton from "@/components/story/follow-story-button";
import NsfwStoryNotice from "@/components/story/nsfw-story-notice";
import { personName } from "@ostracon/shared/display-name";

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

  const [{ data: post }, { count: commentCount }, summaries, readerStyle] = await Promise.all([
    supabase
      .from("fragments")
      .select("id, title, content, published_at, comments_open, reactions_open, is_nsfw, is_sensitive")
      .eq("id", current.id)
      .maybeSingle(),
    supabase
      .from("fragment_comments")
      .select("id", { count: "exact", head: true })
      .eq("fragment_id", current.id),
    loadReactionSummaries(client, [current.id]),
    readerStyleOf(user?.id ?? null),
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

  const reactions =
    summaries[current.id] ?? placeholderReactionSummary();
  const navClass =
    "press flex h-12 min-w-0 items-center justify-center rounded-pill px-4 text-ui font-medium";

  return (
    <article className="mx-auto flex w-full max-w-column flex-col">
      <ReaderSurface initial={{ theme: readerStyle.theme, font: readerStyle.font }} allowed={readerStyle.allowed}>
      <ChapterReader
        storyId={story.id}
        chapterId={current.id}
        content={post.content}
        number={current.number}
        total={chapters.length}
        initialPosition={saved}
        trackProgress={!!user}
        intro={
          <header className="flex flex-col gap-2">
            <Link
              href={`/story/${story.id}`}
              className="self-start text-label uppercase text-coral-ink underline-offset-2 hover:underline"
            >
              {story.title}
            </Link>
            <h1 className="break-words font-reading text-[1.875rem] font-medium leading-[1.15]">
              {chapterTitle(post.title, current.number)}
            </h1>
            <p className="text-ui-sm text-pencil">
              {view.author && (
                <>
                  <Link href={`/profile/${view.author.username}`} className="hover:text-ink hover:underline">
                    {personName(view.author.display_name, view.author.username)}
                  </Link>
                  {" · "}
                </>
              )}
              {minutes} min read
              {post.is_sensitive && <SensitiveMark />}
            </p>
            {story.content_warning && <CwChip label={story.content_warning} className="self-start" />}
          </header>
        }
      >
        <ChapterReactions
          chapterId={current.id}
          initial={reactions}
          allowed={post.reactions_open !== false}
          signedIn={!!user}
          isSensitive={!!post.is_sensitive}
          authorName={view.author ? personName(view.author.display_name, view.author.username) : null}
        />

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/post/${current.id}#comments`}
            className="press inline-flex h-11 items-center gap-2 rounded-pill px-3 text-ui text-pencil hover:bg-sand hover:text-ink"
          >
            <IconMessage size={18} aria-hidden="true" />
            {chapterCommentsLabel(post.comments_open !== false, commentCount ?? 0)}
          </Link>
          {!view.isOwner && user && !next && (
            <FollowStoryButton storyId={story.id} initialFollowing={view.following} className="ml-auto" />
          )}
        </div>
      </ChapterReader>

      <nav
        aria-label="Chapters"
        className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-10 -mx-gutter mt-8 flex gap-2 border-t border-rule bg-paper/95 px-4 pb-3 pt-2.5 backdrop-blur md:-mx-6 lg:bottom-0 lg:mx-0 lg:px-0 lg:pb-5"
      >
        {prev ? (
          <Link
            href={`/story/${story.id}/${prev.id}`}
            aria-label={`Previous chapter: ${chapterTitle(prev.title, prev.number)}`}
            className={`${navClass} flex-1 border border-rule-strong text-ink hover:bg-sand`}
          >
            Previous
          </Link>
        ) : (
          <Link href={`/story/${story.id}`} className={`${navClass} flex-1 border border-rule-strong text-ink hover:bg-sand`}>
            Contents
          </Link>
        )}
        {next ? (
          <Link
            href={`/story/${story.id}/${next.id}`}
            className={`${navClass} flex-[2] bg-coral text-on-coral hover:bg-coral/90`}
          >
            <span className="truncate">Next · {chapterTitle(next.title, next.number)}</span>
          </Link>
        ) : (
          <Link
            href={`/story/${story.id}`}
            className={`${navClass} flex-[2] bg-ink text-paper hover:bg-ink/90`}
          >
            <span className="truncate">{chapterEndLabel(story.status)}</span>
          </Link>
        )}
      </nav>
      </ReaderSurface>
    </article>
  );
}

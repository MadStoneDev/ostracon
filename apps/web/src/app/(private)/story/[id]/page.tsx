import Link from "next/link";
import { notFound } from "next/navigation";
import { IconChartBar, IconCheck, IconPencil } from "@tabler/icons-react";
import type { SupabaseClient } from "@supabase/supabase-js";

import { createClient } from "@/utils/supabase/server";
import { getStoryView, isHiddenNsfwStory } from "@/lib/server/stories";
import { ViewableImage } from "@/components/ui/image-viewer";
import {
  STORY_STATUS_LABELS,
  chapterRowMeta,
  chapterTitle,
  readTimeLabel,
  resumeLabel,
  storyStatsLabel,
} from "@ostracon/shared/story-rules";
import { STORY_STATS_COPY } from "@ostracon/shared/story-stats";
import { cn } from "@/lib/utils";
import StoryCover from "@/components/story/story-cover";
import FollowStoryButton from "@/components/story/follow-story-button";
import NsfwStoryNotice from "@/components/story/nsfw-story-notice";
import StoryBackButton from "@/components/story/story-back-button";
import { SupporterBadge, VerifiedBadge } from "@/components/ui/badges";
import { Avatar } from "@/components/ui/avatar";
import { CwChip, NsfwChip } from "@/components/ui/chip";
import { isArchived } from "@ostracon/shared/post-rules";
import { personName } from "@ostracon/shared/display-name";

type PageProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: PageProps) {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("stories").select("title").eq("id", id).maybeSingle();
  return { title: `${data?.title ?? "Story"} · Ostracon` };
}

/**
 * A story's contents page (StoryContents.dc.html): the cover, its status,
 * title, author and blurb, Continue and Follow, and the chapters with your
 * read markers.
 */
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
  const chapterCount = readerChapters.length;
  // "Reading": where Continue goes, once they've started.
  const readingId = user && resume?.started ? resume.chapterId : null;

  return (
    <article className="mx-auto flex w-full max-w-column flex-col">
      {/* Cover */}
      <div className="relative -mx-gutter -mt-2 h-[300px] overflow-hidden md:-mx-6 lg:mx-0 lg:mt-0 lg:rounded-card-lg">
        {story.cover_url ? (
          <ViewableImage
            src={story.cover_url}
            alt={story.cover_alt}
            label={`Cover of ${story.title}`}
            className="absolute inset-0 h-full w-full"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={story.cover_url}
              alt={story.cover_alt || `Cover of ${story.title}`}
              className="absolute inset-0 h-full w-full object-cover"
            />
          </ViewableImage>
        ) : (
          <div className="absolute inset-0 grid place-items-center bg-sand">
            <StoryCover title={story.title} author={author ? personName(author.display_name, author.username) : null} size="md" />
          </div>
        )}
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-ink/15 via-transparent via-30% to-paper"
        />
        <StoryBackButton fallback={author ? `/profile/${author.username}` : "/explore"} />
      </div>

      {/* Details */}
      <section className="relative -mt-10 flex flex-col gap-2.5 pb-[18px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex h-6 items-center rounded-pill bg-ink px-2.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-paper">
            {STORY_STATUS_LABELS[story.status]}
          </span>
          {story.is_nsfw && <NsfwChip className="h-6" />}
          {story.content_warning && <CwChip label={story.content_warning} className="h-6" />}
        </div>

        <h1 className="break-words font-reading text-[1.875rem] font-medium leading-[1.12]">{story.title}</h1>

        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-ui">
          {author ? (
            <Link
              href={`/profile/${author.username}`}
              className="inline-flex items-center gap-1.5 font-semibold hover:text-coral-ink"
            >
              <Avatar src={author.avatar_url} name={author.username} size="xs" />{personName(author.display_name, author.username)}
              {author.supporter && <SupporterBadge colour={author.profileColour} />}
              {author.is_verified && <VerifiedBadge />}
            </Link>
          ) : (
            <span>someone</span>
          )}
          {community && (
            <span className="text-pencil">
              in{" "}
              <Link href={`/connect/${community.name}`} className="text-ink hover:text-coral-ink">
                {community.display_name || community.name}
              </Link>
            </span>
          )}
        </p>

        {story.blurb && (
          <p className="whitespace-pre-line font-reading text-[1.0625rem] leading-[1.55] text-ink/85">
            {story.blurb}
          </p>
        )}

        <p className="text-ui-sm text-pencil">
          {storyStatsLabel(chapterCount, story.read_count, view.followerCount)}
        </p>

        <div className="flex flex-wrap gap-2 pt-1">
          {resume && (
            <Link
              href={`/story/${story.id}/${resume.chapterId}`}
              className="press flex h-12 min-w-[12rem] flex-1 items-center justify-center rounded-pill bg-ink px-5 text-ui-lg font-medium text-paper hover:bg-ink/90"
            >
              {resumeLabel(resume)}
            </Link>
          )}
          {!isOwner && user && <FollowStoryButton storyId={story.id} initialFollowing={view.following} />}
          {isOwner && (
            <Link
              href={`/story/${story.id}/edit`}
              className="press inline-flex h-12 items-center gap-2 rounded-pill border border-rule-strong px-[18px] text-ui-lg font-medium hover:bg-sand"
            >
              <IconPencil size={18} aria-hidden="true" />
              Edit story
            </Link>
          )}
          {isOwner && author?.supporter && (
            <Link
              href={`/profile/analytics?story=${story.id}`}
              className="press inline-flex h-12 items-center gap-2 rounded-pill border border-rule-strong px-[18px] text-ui-lg font-medium hover:bg-sand"
            >
              <IconChartBar size={18} aria-hidden="true" />
              {STORY_STATS_COPY.title}
            </Link>
          )}
        </div>
      </section>

      {/* Contents */}
      <section aria-labelledby="contents" className="flex flex-col">
        <h2 id="contents" className="mx-1 mb-1.5 text-label uppercase text-pencil">
          Contents
        </h2>
        {list.length === 0 ? (
          <p className="mx-1 py-4 text-ui text-pencil">
            {isOwner ? "No chapters yet. Add the first from Edit story." : "No chapters yet."}
          </p>
        ) : (
          <ol className="flex flex-col">
            {list.map((c) => {
              const number = numbers.get(c.id);
              const live = number !== undefined;
              const isRead = !!user && read.has(c.id);
              const isReading = c.id === readingId && !isRead;
              const title = chapterTitle(c.title, number);
              const meta = chapterRowMeta({
                live,
                isRemoved: !!c.deleted_at,
                isArchived: isArchived(c.visibility),
                isDraft: !!c.is_draft && !c.scheduled_for,
                publishedAt: live ? (c.published_at ?? c.created_at) : c.scheduled_for,
                readTime: readTimeLabel(c.word_count),
              });
              return (
                <li key={c.id}>
                  <Link
                    href={live ? `/story/${story.id}/${c.id}` : `/post/${c.id}/edit`}
                    aria-current={isReading ? "step" : undefined}
                    className="flex min-h-14 items-center gap-3 border-b border-rule px-1.5 py-2 hover:bg-sand/60"
                  >
                    <span className="w-7 shrink-0 font-reading text-ui-lg font-medium tabular-nums text-pencil">
                      {number ?? "–"}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className={cn("truncate text-ui-lg font-medium", isRead && "text-pencil")}>
                        {title}
                      </span>
                      {meta && <span className="text-ui-xs text-pencil">{meta}</span>}
                    </span>
                    {isRead ? (
                      <span className="inline-flex shrink-0 items-center gap-1 text-ui-xs font-semibold text-pencil">
                        <IconCheck size={14} aria-hidden="true" />
                        Read
                      </span>
                    ) : isReading ? (
                      <span className="shrink-0 text-ui-xs font-semibold text-coral-ink">Reading</span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </article>
  );
}

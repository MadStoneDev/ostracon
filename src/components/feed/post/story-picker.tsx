"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { IconAlertTriangle, IconBook, IconPlus } from "@tabler/icons-react";
import { listMyStories } from "@/actions/story-actions";
import type { StoryListItem } from "@/lib/server/stories";

export type PickedStory = Pick<
  StoryListItem,
  "id" | "title" | "is_nsfw" | "content_warning" | "community_id" | "chapterCount"
>;

/**
 * Story mode on the Write screen: which of your stories this chapter is for
 * (or make a new one). A chapter being edited stays in its story.
 */
export default function StoryPicker({
  storyId,
  locked,
  onChange,
}: {
  storyId: string | null;
  locked: boolean;
  onChange: (story: PickedStory | null) => void;
}) {
  const [stories, setStories] = useState<PickedStory[] | null>(null);

  useEffect(() => {
    let live = true;
    listMyStories().then((s) => {
      if (!live) return;
      setStories(s);
      const picked = s.find((x) => x.id === storyId) ?? (!locked && !storyId ? s[0] : null);
      onChange(picked ?? null);
    });
    return () => {
      live = false;
    };
    // Load once; onChange is the parent's setter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (stories === null) {
    return <div className="h-11 rounded-xl animate-pulse bg-neutral-200 dark:bg-neutral-800" />;
  }

  const current = stories.find((s) => s.id === storyId) ?? null;

  if (stories.length === 0) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-700">
        <p className="text-sm opacity-80">
          Chapters belong to a story. Start one first: a title, a short blurb and (if you like) a
          cover.
        </p>
        <Link
          href="/story/new"
          className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full bg-primary text-light text-sm font-semibold"
        >
          <IconPlus size={16} stroke={1.5} />
          New story
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <IconBook size={18} stroke={1.5} className="opacity-60" aria-hidden />
        {locked ? (
          <span className="text-sm font-semibold">{current?.title ?? "Your story"}</span>
        ) : (
          <>
            <label htmlFor="story-picker" className="sr-only">
              Story
            </label>
            <select
              id="story-picker"
              value={storyId ?? ""}
              onChange={(e) => onChange(stories.find((s) => s.id === e.target.value) ?? null)}
              className="h-9 px-3 rounded-full bg-neutral-100 dark:bg-neutral-800 text-sm font-semibold max-w-[16rem] focus:outline-none focus:ring-2 focus:ring-primary"
            >
              {stories.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
            <Link
              href="/story/new"
              className="inline-flex items-center gap-1 h-9 px-3 rounded-full text-xs font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <IconPlus size={14} stroke={1.5} />
              New story
            </Link>
          </>
        )}
        {current && !locked && (
          <span className="text-xs opacity-60">Chapter {current.chapterCount + 1}</span>
        )}
      </div>
      {current && (current.is_nsfw || current.content_warning) && (
        <p className="flex items-center gap-1.5 text-xs opacity-70">
          <IconAlertTriangle size={14} stroke={1.5} />
          From the story:
          {current.is_nsfw && " NSFW"}
          {current.is_nsfw && current.content_warning && ","}
          {current.content_warning && ` content warning “${current.content_warning}”`}
        </p>
      )}
    </div>
  );
}

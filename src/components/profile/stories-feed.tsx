import Link from "next/link";
import { IconPlus } from "@tabler/icons-react";
import StoryCover from "@/components/story/story-cover";
import { STORY_STATUS_LABELS, type StoryStatus } from "@/lib/story-rules";

export type ProfileStory = {
  id: string;
  title: string;
  blurb: string | null;
  cover_url: string | null;
  status: StoryStatus;
  is_nsfw: boolean;
  read_count: number;
  chapterCount: number;
};

/** The Stories tab on a profile. */
export default function StoriesFeed({
  stories,
  isOwnProfile,
  username,
}: {
  stories: ProfileStory[];
  isOwnProfile: boolean;
  username: string;
}) {
  return (
    <div className="grid gap-3 py-4">
      {isOwnProfile && (
        <Link
          href="/story/new"
          className="inline-flex items-center gap-1.5 w-fit h-10 px-4 rounded-full border border-neutral-300 dark:border-neutral-700 text-sm font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800"
        >
          <IconPlus size={16} stroke={1.5} />
          New story
        </Link>
      )}
      {stories.length === 0 ? (
        <p className="text-sm opacity-60 py-6 text-center">
          {isOwnProfile ? "You haven't started a story yet." : `@${username} hasn't posted a story yet.`}
        </p>
      ) : (
        <ul className="grid gap-3">
          {stories.map((s) => (
            <li key={s.id}>
              <Link
                href={`/story/${s.id}`}
                className="flex gap-4 p-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 hover:border-primary/50 transition-colors"
              >
                <StoryCover title={s.title} coverUrl={s.cover_url} size="sm" />
                <div className="min-w-0 grid content-start gap-1">
                  <h3 className="font-serif text-lg font-semibold leading-tight truncate">{s.title}</h3>
                  <p className="text-xs opacity-60">
                    {STORY_STATUS_LABELS[s.status]} · {s.chapterCount}{" "}
                    {s.chapterCount === 1 ? "chapter" : "chapters"} · {Number(s.read_count)}{" "}
                    {Number(s.read_count) === 1 ? "read" : "reads"}
                    {s.is_nsfw && " · NSFW"}
                    {isOwnProfile && s.chapterCount === 0 && " · not published yet"}
                  </p>
                  {s.blurb && <p className="text-sm opacity-80 line-clamp-2">{s.blurb}</p>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

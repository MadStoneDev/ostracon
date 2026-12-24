import Link from "next/link";
import { IconPlus } from "@tabler/icons-react";
import StoryCover from "@/components/story/story-cover";
import { STORY_STATUS_LABELS, type StoryStatus } from "@ostracon/shared/story-rules";
import { publicCount } from "@ostracon/shared/story-stats";
import { NEW_STORY_LABEL, storiesEmpty } from "@ostracon/shared/profile-copy";

export type ProfileStory = {
  id: string;
  title: string;
  blurb: string | null;
  cover_url: string | null;
  status: StoryStatus;
  is_nsfw: boolean;
  /** Null under 5. */
  read_count: number | null;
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
    <div className="flex flex-col gap-3 py-4">
      {isOwnProfile && (
        <Link
          href="/story/new"
          className="press inline-flex h-9 w-fit items-center gap-1.5 rounded-pill border border-rule-strong px-4 text-ui font-medium hover:bg-sand"
        >
          <IconPlus size={16} stroke={1.5} />
          {NEW_STORY_LABEL}
        </Link>
      )}
      {stories.length === 0 ? (
        <p className="py-6 text-center text-ui text-pencil">
          {storiesEmpty(isOwnProfile, username).title}.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {stories.map((s) => (
            <li key={s.id}>
              <Link
                href={`/story/${s.id}`}
                className="press flex gap-4 rounded-card-lg border border-rule bg-sheet p-3 hover:bg-sand/40"
              >
                <StoryCover title={s.title} coverUrl={s.cover_url} size="sm" />
                <div className="min-w-0 grid content-start gap-1">
                  <h3 className="truncate font-reading text-title font-medium">{s.title}</h3>
                  <p className="text-ui-xs text-pencil">
                    {STORY_STATUS_LABELS[s.status]} · {s.chapterCount}{" "}
                    {s.chapterCount === 1 ? "chapter" : "chapters"} · {publicCount(s.read_count)} reads
                    {s.is_nsfw && " · NSFW"}
                    {isOwnProfile && s.chapterCount === 0 && " · not published yet"}
                  </p>
                  {s.blurb && <p className="line-clamp-2 text-ui-sm text-ink/85">{s.blurb}</p>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

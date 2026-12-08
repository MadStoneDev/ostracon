import Link from "next/link";
import { IconBook, IconChevronRight } from "@tabler/icons-react";
import type { StoryView } from "@/lib/server/stories";

/** On a chapter's post page: which story it's from, and a way to read it there. */
export default function ChapterOfStory({ view, chapterId }: { view: StoryView; chapterId: string }) {
  const chapter = view.readerChapters.find((c) => c.id === chapterId);
  const total = view.readerChapters.length;
  return (
    <Link
      href={chapter ? `/story/${view.story.id}/${chapterId}` : `/story/${view.story.id}`}
      className="press-card mb-4 flex items-center justify-between gap-3 rounded-card-lg border border-rule bg-sheet px-4 py-3 hover:bg-sand/50"
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <IconBook size={20} className="shrink-0 text-coral-ink" aria-hidden="true" />
        <span className="min-w-0">
          <span className="block text-label uppercase text-pencil">
            {chapter ? `Chapter ${chapter.number} of ${total}` : "Story chapter"}
          </span>
          <span className="block truncate font-reading text-title font-medium">{view.story.title}</span>
        </span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-1 text-ui font-medium text-coral-ink">
        {chapter ? "Read in the reader" : "Contents"}
        <IconChevronRight size={16} aria-hidden="true" />
      </span>
    </Link>
  );
}

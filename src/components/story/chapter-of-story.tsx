import Link from "next/link";
import { IconBook, IconChevronRight } from "@tabler/icons-react";
import type { StoryView } from "@/lib/server/stories";

/** On a chapter's post page: which story it's from, and a way to read it there. */
export default function ChapterOfStory({ view, chapterId }: { view: StoryView; chapterId: string }) {
  const chapter = view.readerChapters.find((c) => c.id === chapterId);
  const total = view.readerChapters.length;
  return (
    <aside className="my-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/50 overflow-hidden">
      <Link
        href={chapter ? `/story/${view.story.id}/${chapterId}` : `/story/${view.story.id}`}
        className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-neutral-100 dark:hover:bg-neutral-800/50 transition-colors"
      >
        <span className="flex items-center gap-2 min-w-0">
          <IconBook size={18} stroke={1.5} className="text-primary shrink-0" />
          <span className="min-w-0">
            <span className="block text-[11px] uppercase tracking-wider opacity-60 font-semibold">
              {chapter ? `Chapter ${chapter.number} of ${total}` : "Story chapter"}
            </span>
            <span className="block text-sm font-semibold truncate">{view.story.title}</span>
          </span>
        </span>
        <span className="inline-flex items-center gap-1 text-xs text-primary font-semibold shrink-0">
          {chapter ? "Read in the reader" : "Contents"}
          <IconChevronRight size={14} stroke={1.5} />
        </span>
      </Link>
    </aside>
  );
}

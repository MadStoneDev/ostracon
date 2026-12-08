import Link from "next/link";
import { IconBookmarks, IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import type { SeriesContext } from "@/actions/series-actions";
import FollowThreadButton from "@/components/feed/post/follow-thread-button";

interface SeriesNavProps {
  context: SeriesContext;
  authorUsername: string;
}

export default function SeriesNav({ context, authorUsername }: SeriesNavProps) {
  const { title, slug, total, position, prev, next } = context;

  return (
    <aside className="my-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/50 overflow-hidden">
      <Link
        href={`/profile/${authorUsername}/series/${slug}`}
        className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-neutral-100 dark:hover:bg-neutral-800/50 transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          <IconBookmarks size={16} className="text-primary flex-shrink-0" />
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wide opacity-50 font-semibold">
              {position ? `Part ${position}` : "Part of"} · {total} {total === 1 ? "post" : "posts"}
            </div>
            <div className="text-sm font-semibold truncate">{title}</div>
          </div>
        </div>
        <span className="text-xs text-primary font-semibold flex-shrink-0">
          View thread →
        </span>
      </Link>

      {context.following !== null && (
        <div className="px-4 py-2 border-t border-neutral-200 dark:border-neutral-800">
          <FollowThreadButton
            authorId={context.authorId}
            slug={slug}
            initialFollowing={context.following}
          />
        </div>
      )}

      {(prev || next) && (
        <div className="grid grid-cols-2 divide-x divide-neutral-200 dark:divide-neutral-800 border-t border-neutral-200 dark:border-neutral-800">
          {prev ? (
            <Link
              href={`/post/${prev.id}`}
              className="flex items-center gap-2 px-3 py-2.5 hover:bg-neutral-100 dark:hover:bg-neutral-800/50 transition-colors min-w-0"
            >
              <IconChevronLeft size={16} className="flex-shrink-0 opacity-60" />
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wide opacity-50 font-semibold">
                  Previous
                </div>
                <div className="text-xs font-medium truncate">
                  {prev.title || `Part ${prev.series_position ?? "—"}`}
                </div>
              </div>
            </Link>
          ) : (
            <div />
          )}
          {next ? (
            <Link
              href={`/post/${next.id}`}
              className="flex items-center justify-end gap-2 px-3 py-2.5 hover:bg-neutral-100 dark:hover:bg-neutral-800/50 transition-colors min-w-0 text-right"
            >
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wide opacity-50 font-semibold">
                  Next
                </div>
                <div className="text-xs font-medium truncate">
                  {next.title || `Part ${next.series_position ?? "—"}`}
                </div>
              </div>
              <IconChevronRight size={16} className="flex-shrink-0 opacity-60" />
            </Link>
          ) : (
            <div />
          )}
        </div>
      )}
    </aside>
  );
}

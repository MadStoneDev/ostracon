import Link from "next/link";
import { IconBookmarks, IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import type { SeriesContext } from "@/actions/series-actions";
import FollowThreadButton from "@/components/feed/post/follow-thread-button";
import AddPartButton from "@/components/feed/post/add-part-button";

interface SeriesNavProps {
  context: SeriesContext;
  authorUsername: string;
}

export default function SeriesNav({ context, authorUsername }: SeriesNavProps) {
  const { title, slug, total, position, prev, next } = context;

  return (
    <aside className="my-4 rounded-card border border-rule bg-sheet text-ink overflow-hidden">
      <Link
        href={`/profile/${authorUsername}/series/${slug}`}
        className="flex items-center justify-between gap-3 min-h-tap px-4 py-3 hover:bg-sand transition-colors duration-160 ease-out"
      >
        <div className="flex items-center gap-2 min-w-0">
          <IconBookmarks size={16} stroke={1.5} className="text-coral-ink flex-shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-label uppercase text-pencil">
              {position ? `Part ${position}` : "Part of"} · {total} {total === 1 ? "post" : "posts"}
            </div>
            <div className="text-ui font-semibold truncate">{title}</div>
          </div>
        </div>
        <span className="text-ui-xs text-coral-ink font-semibold flex-shrink-0">
          View thread →
        </span>
      </Link>

      {/* Your own latest part: carry the thread on (F.39). */}
      {context.addPart !== null && (
        <div className="px-4 py-2.5 border-t border-rule">
          <AddPartButton slug={slug} next={context.addPart} />
        </div>
      )}

      {context.following !== null && (
        <div className="px-4 py-2 border-t border-rule">
          <FollowThreadButton
            authorId={context.authorId}
            slug={slug}
            initialFollowing={context.following}
          />
        </div>
      )}

      {(prev || next) && (
        <div className="grid grid-cols-2 divide-x divide-rule border-t border-rule">
          {prev ? (
            <Link
              href={`/post/${prev.id}`}
              className="flex items-center gap-2 min-h-tap px-3 py-2.5 hover:bg-sand transition-colors duration-160 ease-out min-w-0"
            >
              <IconChevronLeft size={16} stroke={1.5} className="flex-shrink-0 text-pencil" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-label uppercase text-pencil">
                  Previous
                </div>
                <div className="text-ui-xs font-medium truncate">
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
              className="flex items-center justify-end gap-2 min-h-tap px-3 py-2.5 hover:bg-sand transition-colors duration-160 ease-out min-w-0 text-right"
            >
              <div className="min-w-0">
                <div className="text-label uppercase text-pencil">
                  Next
                </div>
                <div className="text-ui-xs font-medium truncate">
                  {next.title || `Part ${next.series_position ?? "—"}`}
                </div>
              </div>
              <IconChevronRight size={16} stroke={1.5} className="flex-shrink-0 text-pencil" aria-hidden="true" />
            </Link>
          ) : (
            <div />
          )}
        </div>
      )}
    </aside>
  );
}

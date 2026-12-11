import React from "react";
import { IconBook2, IconEye } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import HtmlContent from "@/components/feed/html-content-renderer";
import { readingTimeMinutes, wordCount } from "@ostracon/shared/reading";
import { postCoverLabel } from "@ostracon/shared/post-rules";

/** "Marked sensitive · Tap to show" (shared with the app). */
const NSFW_COVER = postCoverLabel({ kind: "nsfw" });

const LONGFORM_WORD_THRESHOLD = 120;

/**
 * A post's title and text, in Newsreader (18px in the feed, 20px on the
 * post page). Long posts get a reading time. NSFW posts the reader has
 * chosen to blur sit behind a "Show" overlay.
 */
export const PostContent = React.memo(function PostContent({
  postId,
  title = "",
  content,
  truncate,
  isExpanded,
  blurred,
  onReveal,
}: {
  postId: string;
  title?: string;
  content: string;
  truncate?: boolean;
  isExpanded?: boolean;
  blurred: boolean;
  onReveal: () => void;
}) {
  const words = wordCount(content);
  const isLongform = words >= LONGFORM_WORD_THRESHOLD;

  return (
    <div className="relative">
      <div
        className={cn(
          "flex flex-col gap-2 font-reading",
          isExpanded ? "text-body-lg" : "text-body-sm",
          blurred && "pointer-events-none select-none blur-md",
        )}
        aria-hidden={blurred || undefined}
      >
        {title && (
          <h3 className={cn("font-medium leading-tight", isExpanded ? "text-h1" : "text-title")}>
            {title}
          </h3>
        )}
        {isLongform && (
          <p className="flex items-center gap-1.5 font-sans text-ui-xs text-pencil">
            <IconBook2 size={14} aria-hidden="true" />
            {readingTimeMinutes(content)} min read · {words.toLocaleString()} words
          </p>
        )}
        <HtmlContent
          postId={postId}
          content={content}
          truncate={truncate}
          isExpanded={isExpanded}
          maxLines={6}
        />
      </div>

      {blurred && (
        <div className="absolute inset-0 grid place-items-center">
          <button
            type="button"
            onClick={onReveal}
            className="press inline-flex h-11 items-center gap-2 rounded-pill border border-rule-strong bg-sheet px-4 text-ui font-medium text-ink shadow-raised hover:bg-sand"
          >
            <IconEye size={18} aria-hidden="true" />
            {NSFW_COVER.title} · {NSFW_COVER.action}
          </button>
        </div>
      )}
    </div>
  );
});

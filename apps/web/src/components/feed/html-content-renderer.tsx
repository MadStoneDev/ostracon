import React, { useRef, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { sanitizePostHtml } from "@/utils/sanitize-html";
import { linkMentions } from "@/lib/mention-html";
import { spoilerPattern } from "@ostracon/shared/rich-text";

// Convert ||spoiler text|| into collapsible spans (the app reads the same
// pattern, packages/shared/src/rich-text.ts). Runs before sanitize; the
// resulting <span class="spoiler"> is allowed through.
function transformSpoilers(html: string): string {
  return html.replace(spoilerPattern(), (_m, inner) => `<span class="spoiler" data-spoiler="1">${inner}</span>`);
}

interface HtmlContentProps {
  postId: string;
  content: string;
  truncate?: boolean;
  isExpanded?: boolean;
  maxLines?: number;
  showExpandButton?: boolean;
}

export default function HtmlContent({
  postId,
  content,
  truncate = true,
  isExpanded = false,
  maxLines = 8,
  showExpandButton = true,
}: HtmlContentProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [isTruncated, setIsTruncated] = useState(false);
  const router = useRouter();

  useEffect(() => {
    // Check if content needs truncation
    if (truncate && !isExpanded && contentRef.current) {
      const contentElement = contentRef.current;
      const lineHeight = parseInt(
        getComputedStyle(contentElement).lineHeight || "24",
      );
      const maxHeight = lineHeight * maxLines;

      // Set truncated state if content is taller than maxHeight
      if (contentElement.scrollHeight > maxHeight) {
        setIsTruncated(true);
      } else {
        setIsTruncated(false);
      }
    } else {
      setIsTruncated(false);
    }
  }, [content, truncate, isExpanded, maxLines]);

  // @mentions become profile links after sanitising (F.23).
  const sanitizedContent = linkMentions(sanitizePostHtml(transformSpoilers(content)));

  // A mention opens the profile without reloading the page.
  const onClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>("a.mention");
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    router.push(link.getAttribute("href") ?? "/");
  };

  // Click-to-reveal on spoiler spans
  useEffect(() => {
    const root = contentRef.current;
    if (!root) return;
    const spoilers = root.querySelectorAll<HTMLElement>("span.spoiler");
    const handler = (e: Event) => {
      const el = e.currentTarget as HTMLElement;
      el.classList.toggle("revealed");
    };
    spoilers.forEach((el) => {
      el.setAttribute("role", "button");
      el.setAttribute("tabindex", "0");
      el.setAttribute("aria-label", el.classList.contains("revealed") ? "Hide spoiler" : "Reveal spoiler");
      el.addEventListener("click", handler);
    });
    return () => {
      spoilers.forEach((el) => el.removeEventListener("click", handler));
    };
  }, [sanitizedContent]);

  return (
    <div className="html-content-container">
      <div
        ref={contentRef}
        onClick={onClick}
        className="text-ink whitespace-pre-wrap break-words [&_a]:text-coral-ink [&_a]:underline [&_a]:underline-offset-2 [&_a.mention]:font-medium [&_a.mention]:no-underline [&_a.mention:hover]:underline"
        style={{
          maxHeight: truncate && !isExpanded ? `${maxLines * 1.5}em` : "none",
          overflow: truncate && !isExpanded ? "hidden" : "visible",
        }}
        dangerouslySetInnerHTML={{ __html: sanitizedContent }}
      />

      {isTruncated && !isExpanded && showExpandButton && (
        <div className="relative">
          <div className="pointer-events-none absolute -top-10 left-0 right-0 h-10 bg-gradient-to-t from-sheet to-transparent" />
          <div className="mt-1 flex">
            <Link
              href={`/post/${postId}`}
              className="tap-extend font-sans text-ui font-medium text-coral-ink underline-offset-2 hover:underline"
            >
              Read more
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

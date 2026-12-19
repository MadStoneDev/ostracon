"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { IconArrowLeft, IconMoon, IconSun } from "@tabler/icons-react";
import { useTheme } from "next-themes";
import HtmlContent from "@/components/feed/html-content-renderer";
import { saveStoryProgress } from "@/actions/story-actions";
import { READ_THRESHOLD } from "@ostracon/shared/story-rules";
import { READER_TEXT_LABELS, READER_TEXT_PX, nextReaderTextSize } from "@ostracon/shared/reader-text-size";
import { ReaderStyleButton } from "@/components/story/reader-style";
import { useReaderTextSize } from "@/hooks/use-reader-text-size";

/** The nearest scrolling ancestor, or null for the window. */
function scrollParent(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement ?? null;
  while (node) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

/** How far through the element the reader is: 0 (top) to 1 (bottom in view). */
function positionIn(el: HTMLElement, scroller: HTMLElement | null): number {
  const rect = el.getBoundingClientRect();
  const bottom = scroller
    ? Math.min(window.innerHeight, scroller.getBoundingClientRect().bottom)
    : window.innerHeight;
  if (rect.height <= 0) return 1;
  return Math.min(1, Math.max(0, (bottom - rect.top) / rect.height));
}

/**
 * The chapter reader (Reader.dc.html): a header with the way back to the
 * contents, "Chapter 4 of 9", the text size (Aa: small, medium, large,
 * remembered on this device) and night, a progress bar through the story, then the
 * chapter. Saves the reader's place as they scroll (and marks the chapter
 * read near the end), and puts them back where they left off. `intro` goes
 * above the text (story name, chapter title), `children` after it.
 */
export default function ChapterReader({
  storyId,
  chapterId,
  content,
  number,
  total,
  initialPosition,
  trackProgress,
  intro,
  children,
}: {
  storyId: string;
  chapterId: string;
  content: string;
  number: number;
  total: number;
  initialPosition: number;
  trackProgress: boolean;
  intro?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const textSize = useReaderTextSize();
  const { resolvedTheme, setTheme } = useTheme();
  // The theme is only known in the browser: show the moon until hydrated.
  const hydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const night = hydrated && resolvedTheme === "dark";
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(initialPosition);
  const latest = useRef(initialPosition);
  const lastSaved = useRef<number | null>(null);
  const markedRead = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const save = useCallback(
    (read?: boolean) => {
      if (!trackProgress) return;
      const pos = latest.current;
      if (!read && lastSaved.current !== null && Math.abs(pos - lastSaved.current) < 0.02) return;
      lastSaved.current = pos;
      void saveStoryProgress(storyId, chapterId, pos, read || undefined);
    },
    [storyId, chapterId, trackProgress],
  );

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const scroller = scrollParent(el);

    // Back to where they were.
    if (initialPosition > 0.02 && initialPosition < READ_THRESHOLD) {
      const rect = el.getBoundingClientRect();
      const bottom = scroller
        ? Math.min(window.innerHeight, scroller.getBoundingClientRect().bottom)
        : window.innerHeight;
      const delta = rect.top + initialPosition * rect.height - bottom;
      if (scroller) scroller.scrollBy({ top: delta });
      else window.scrollBy({ top: delta });
    }

    const update = () => {
      const pos = Math.round(positionIn(el, scroller) * 1000) / 1000;
      latest.current = pos;
      setPosition(pos);
      if (pos >= READ_THRESHOLD && !markedRead.current) {
        markedRead.current = true;
        save(true);
        return;
      }
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => save(), 3000);
    };

    update();
    // Opening a chapter is a place to resume from, even before scrolling.
    if (!markedRead.current) save();

    const onHide = () => {
      if (document.visibilityState === "hidden") save();
    };
    document.addEventListener("scroll", update, { capture: true, passive: true });
    window.addEventListener("resize", update);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("scroll", update, { capture: true });
      window.removeEventListener("resize", update);
      document.removeEventListener("visibilitychange", onHide);
      if (timer.current) clearTimeout(timer.current);
      save();
    };
  }, [initialPosition, save]);

  const overall = total > 0 ? ((number - 1 + position) / total) * 100 : 0;
  const nextSize = READER_TEXT_LABELS[nextReaderTextSize(textSize.size)];

  return (
    <>
      <header className="sticky top-16 z-20 -mx-gutter flex flex-col gap-1.5 bg-paper/95 px-3 pt-2 backdrop-blur md:-mx-6 lg:top-0 lg:mx-0 lg:px-0">
        <div className="flex items-center justify-between">
          <Link
            href={`/story/${storyId}`}
            aria-label="Back to contents"
            className="press grid size-11 place-items-center rounded-full text-ink hover:bg-sand"
          >
            <IconArrowLeft size={22} aria-hidden="true" />
          </Link>
          <span className="text-ui-sm text-pencil tabular-nums">
            Chapter {number} of {total}
          </span>
          <span className="flex items-center">
            <ReaderStyleButton />
            <button
              type="button"
              onClick={textSize.cycle}
              aria-label={`Text size: ${READER_TEXT_LABELS[textSize.size]}. Change to ${nextSize}`}
              className="press grid size-11 place-items-center rounded-full font-reading text-[1rem] font-medium text-ink hover:bg-sand"
            >
              Aa
            </button>
            <button
              type="button"
              onClick={() => setTheme(night ? "light" : "dark")}
              aria-label={night ? "Day" : "Night"}
              className="press grid size-11 place-items-center rounded-full text-ink hover:bg-sand"
            >
              {night ? <IconSun size={20} aria-hidden="true" /> : <IconMoon size={20} aria-hidden="true" />}
            </button>
          </span>
        </div>
        <div
          className="h-[3px] overflow-hidden rounded-pill bg-rule-strong/30"
          role="progressbar"
          aria-label="Progress through the story"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(overall)}
        >
          <div
            className="h-full bg-coral transition-[width] duration-200 ease-out motion-reduce:transition-none"
            style={{ width: `${overall}%` }}
          />
        </div>
      </header>

      <div className="flex flex-col gap-[18px] px-1.5 pt-[26px] sm:px-2">
        {intro}
        <div
          ref={ref}
          className="font-reading leading-[1.7] text-ink [&_.html-content-container_div]:whitespace-normal [&_p]:mb-[1em]"
          style={{ fontSize: `${READER_TEXT_PX[textSize.size]}px` }}
        >
          <HtmlContent postId={chapterId} content={content} truncate={false} showExpandButton={false} />
        </div>
        {children}
      </div>
    </>
  );
}

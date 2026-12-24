"use client";

import * as React from "react";
import Link from "next/link";

import { cn } from "@/lib/utils";

export type TabItem<T extends string> = {
  value: T;
  label: React.ReactNode;
  /** A number after the label (pencil). */
  count?: number;
  /** Render as a link (route tabs) instead of a button. */
  href?: string;
};

/**
 * Tabs with a coral underline (Feed "Following / Discover"). As buttons they
 * are a WAI-ARIA tablist with arrow-key movement; give each panel
 * id={tabPanelId(idBase, value)} and aria-labelledby={tabId(idBase, value)}.
 * With `href`s they render as a nav of links, marked with aria-current.
 */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  idBase = "tabs",
  className,
  fill = false,
}: {
  items: TabItem<T>[];
  value: T;
  onChange?: (value: T) => void;
  ariaLabel: string;
  idBase?: string;
  className?: string;
  /**
   * Equal widths across the row, never scrolling (F.39, the profile's
   * tabs): at 320px and the largest text size a label wraps instead of
   * being cut off.
   */
  fill?: boolean;
}) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const asLinks = items.some((i) => i.href);

  const tabClass = (on: boolean) =>
    cn(
      "relative -mb-px inline-flex items-center gap-1.5 border-b-2 font-sans font-medium transition-colors duration-160 ease-out",
      fill
        ? "min-h-11 min-w-0 flex-1 justify-center px-1 py-2 text-center text-ui-lg leading-tight [overflow-wrap:anywhere]"
        : "h-11 shrink-0 text-ui-lg",
      on ? "border-coral text-ink" : "border-transparent text-pencil hover:text-ink",
    );
  const rowClass = fill ? "flex border-b border-rule" : "flex gap-6 overflow-x-auto border-b border-rule";

  const content = (item: TabItem<T>) => (
    <>
      {item.label}
      {typeof item.count === "number" && (
        <span className="text-ui-sm font-normal tabular-nums text-pencil">{item.count}</span>
      )}
    </>
  );

  if (asLinks) {
    return (
      <nav aria-label={ariaLabel} className={cn(rowClass, className)}>
        {items.map((item) => {
          const on = item.value === value;
          return (
            <Link
              key={item.value}
              href={item.href ?? "#"}
              aria-current={on ? "page" : undefined}
              className={tabClass(on)}
            >
              {content(item)}
            </Link>
          );
        })}
      </nav>
    );
  }

  const onKeyDown = (event: React.KeyboardEvent, index: number) => {
    let next = -1;
    if (event.key === "ArrowRight") next = (index + 1) % items.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + items.length) % items.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    if (next < 0) return;
    event.preventDefault();
    onChange?.(items[next].value);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(rowClass, className)}
    >
      {items.map((item, index) => {
        const on = item.value === value;
        return (
          <button
            key={item.value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            id={tabId(idBase, item.value)}
            type="button"
            role="tab"
            aria-selected={on}
            aria-controls={tabPanelId(idBase, item.value)}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange?.(item.value)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={tabClass(on)}
          >
            {content(item)}
          </button>
        );
      })}
    </div>
  );
}

/**
 * A page's tabs (or the strip they sit in) right under the phone TopBar
 * (DESIGN.md Layout): they stay put while the page scrolls. On phones they
 * reach the screen's edges and cancel <main>'s top padding, so nothing
 * shows between the bar and the tabs; on desktop (no TopBar) they stick to
 * the top of the column.
 */
export const UNDER_TOP_BAR =
  "sticky top-14 z-30 -mx-gutter -mt-2 bg-paper px-gutter md:-mx-6 md:px-6 lg:top-0 lg:z-10 lg:mx-0 lg:mt-0 lg:px-0";

export const tabId = (idBase: string, value: string) => `${idBase}-tab-${value}`;
export const tabPanelId = (idBase: string, value: string) => `${idBase}-panel-${value}`;

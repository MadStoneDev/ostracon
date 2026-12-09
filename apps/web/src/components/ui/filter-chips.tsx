"use client";

import * as React from "react";
import Link from "next/link";

import { cn } from "@/lib/utils";

export type FilterChipItem<T extends string> = {
  value: T;
  label: React.ReactNode;
  /** Render as a link (the choice lives in the URL). */
  href?: string;
};

/**
 * Filter chips (Notifications and Search boards): 36px pills, the chosen
 * one in ink, the rest outlined. Buttons with aria-pressed, or links with
 * aria-current when given hrefs. Scrolls sideways when they don't fit.
 */
export function FilterChips<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  items: readonly FilterChipItem<T>[];
  value: T;
  onChange?: (value: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  const chip = (on: boolean) =>
    cn(
      "press tap-extend inline-flex h-9 shrink-0 items-center rounded-pill border px-3.5 text-ui-sm font-medium",
      on ? "border-ink bg-ink text-paper" : "border-rule-strong bg-transparent text-ink hover:bg-sand",
    );

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn("-mx-1 flex gap-1.5 overflow-x-auto px-1 py-1 [scrollbar-width:none]", className)}
    >
      {items.map((item) => {
        const on = item.value === value;
        return item.href ? (
          <Link
            key={item.value}
            href={item.href}
            aria-current={on ? "page" : undefined}
            className={chip(on)}
            scroll={false}
            replace
          >
            {item.label}
          </Link>
        ) : (
          <button
            key={item.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange?.(item.value)}
            className={chip(on)}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

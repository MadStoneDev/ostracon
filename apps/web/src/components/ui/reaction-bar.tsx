"use client";

import * as React from "react";

import { cn } from "@/lib/utils";
import { REACTION_SETS, type ReactionSummary } from "@ostracon/shared/reactions";
import { ReactionIcon } from "@/components/ui/reaction-icon";

/**
 * A post's reactions: the set that fits the post (Vent, Story or After dark,
 * from packages/shared/src/reactions.ts, Phase D.4), four Tabler icons with a count each.
 * The viewer's pick fills with coral, settles with a small press and its
 * count ticks over. Tapping your pick removes it.
 *
 * - compact (feed cards): icon and count, 44px targets.
 * - full (post page, design board): icon, label and count pills.
 *
 * With `allowed` false (reactions off) counts show but can't be tapped;
 * removing your own still works. Without onReact it is display-only.
 */
export function ReactionBar({
  summary,
  onReact,
  allowed = true,
  busy = false,
  variant = "compact",
  className,
}: {
  summary: ReactionSummary;
  onReact?: (key: string) => void | Promise<void>;
  allowed?: boolean;
  busy?: boolean;
  variant?: "compact" | "full";
  className?: string;
}) {
  const set = REACTION_SETS[summary.set];
  return (
    <div
      role="group"
      aria-label={`${set.name} reactions`}
      aria-busy={busy || undefined}
      className={cn("flex flex-wrap items-center", variant === "full" ? "gap-2.5" : "gap-1", className)}
    >
      {set.reactions.map((r) => {
        const mine = summary.viewerReaction === r.key;
        const count = summary.counts[r.key] ?? 0;
        const canTap = !!onReact && !busy && (allowed || mine);
        return (
          <button
            key={r.key}
            type="button"
            onClick={() => canTap && onReact?.(r.key)}
            disabled={!canTap}
            aria-pressed={mine}
            aria-label={`${r.label}, ${count}${mine ? ", your reaction" : ""}`}
            title={mine ? `${r.label} (tap to remove)` : r.label}
            className={cn(
              "press-reaction inline-flex h-11 min-w-tap items-center justify-center rounded-pill border font-sans font-medium",
              variant === "full" ? "gap-2 px-4 text-ui" : "gap-1 px-[9px] text-ui-xs",
              mine
                ? "border-coral bg-coral text-on-coral"
                : variant === "full"
                  ? "border-rule bg-sheet text-ink hover:bg-sand"
                  : "border-transparent bg-transparent text-pencil hover:bg-sand hover:text-ink",
              !canTap && !mine && "cursor-default",
              !allowed && !mine && "opacity-60",
              busy && "opacity-70",
            )}
          >
            <ReactionIcon icon={r.icon} active={mine} size={20} />
            {variant === "full" && <span>{r.label}</span>}
            <Count value={count} className={cn(variant === "full" && !mine && "text-pencil")} />
          </button>
        );
      })}
    </div>
  );
}

/** A count that ticks over when it changes (not on first paint). */
function Count({ value, className }: { value: number; className?: string }) {
  // Once the count has changed the span keeps the tick class, and keying it
  // by value remounts it (and so replays the tick) on each later change.
  const [prev, setPrev] = React.useState(value);
  const [ticked, setTicked] = React.useState(false);
  if (value !== prev) {
    setPrev(value);
    setTicked(true);
  }
  return (
    <span key={value} className={cn("tabular-nums", ticked && "tick", className)} aria-hidden="true">
      {value}
    </span>
  );
}

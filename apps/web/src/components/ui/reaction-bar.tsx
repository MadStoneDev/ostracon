"use client";

import * as React from "react";

import { cn } from "@/lib/utils";
import { formatCount } from "@ostracon/shared/format-count";
import {
  quickReactions,
  reactionByKey,
  reactionCount,
  type ReactionDef,
  type ReactionSummary,
} from "@ostracon/shared/reactions";

/** How long a press must last to open the people sheet instead of reacting. */
const LONG_PRESS_MS = 450;

/**
 * A post's reactions (packages/shared/src/reactions.ts): its most used ones,
 * topped up with the starters (🫂 😔 ❤️) and your own, up to four, each an
 * emoji with a count and no label (the label is the accessible name). F.32
 * keeps this bar's shape; F.33 brings the picker for the full set. One line that never wraps,
 * fitting a 320px-wide screen: four equal buttons that grow to fill the
 * post's width (inside its padding), 4px apart, each a 44px pill with a
 * faint rule border (DESIGN.md Reactions). The viewer's pick fills with coral, settles
 * with a small press and its count ticks over. Tapping your pick removes it;
 * tapping another replaces it (one reaction per person per post).
 *
 * With onPeople, a right-click or a long press on a reaction opens the
 * people sheet on that reaction's tab instead of reacting.
 *
 * With `allowed` false (reactions off) counts show but can't be tapped;
 * removing your own still works. Without onReact it is display-only.
 */
export function ReactionBar({
  summary,
  onReact,
  onPeople,
  allowed = true,
  busy = false,
  className,
}: {
  summary: ReactionSummary;
  onReact?: (key: string) => void | Promise<void>;
  /** Opens who reacted, on this reaction's tab. */
  onPeople?: (key: string) => void;
  allowed?: boolean;
  busy?: boolean;
  className?: string;
}) {
  const shown = quickReactions(summary)
    .map((key) => reactionByKey(key))
    .filter((r): r is ReactionDef => !!r);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set when a long press opened the sheet, so the click that follows is ignored.
  const longPressed = React.useRef(false);

  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  React.useEffect(() => cancel, []);

  return (
    <div
      role="group"
      aria-label="Reactions"
      aria-busy={busy || undefined}
      className={cn("flex w-full flex-nowrap items-center gap-1", className)}
    >
      {shown.map((r) => {
        const mine = summary.viewerReaction === r.key;
        const count = reactionCount(summary, r.key);
        const canTap = !!onReact && !busy && (allowed || mine);
        return (
          <button
            key={r.key}
            type="button"
            onClick={() => {
              if (longPressed.current) {
                longPressed.current = false;
                return;
              }
              if (canTap) onReact?.(r.key);
            }}
            onContextMenu={
              onPeople
                ? (e) => {
                    e.preventDefault();
                    cancel();
                    onPeople(r.key);
                  }
                : undefined
            }
            onPointerDown={
              onPeople
                ? (e) => {
                    longPressed.current = false;
                    // Mouse users have the right-click; this is for touch and pens.
                    if (e.pointerType === "mouse") return;
                    cancel();
                    timer.current = setTimeout(() => {
                      longPressed.current = true;
                      timer.current = null;
                      onPeople(r.key);
                    }, LONG_PRESS_MS);
                  }
                : undefined
            }
            onPointerUp={onPeople ? cancel : undefined}
            onPointerLeave={onPeople ? cancel : undefined}
            onPointerCancel={onPeople ? cancel : undefined}
            aria-disabled={!canTap || undefined}
            aria-pressed={mine}
            aria-label={`${r.label}, ${count}${mine ? ", your reaction" : ""}`}
            aria-haspopup={onPeople ? "dialog" : undefined}
            title={mine ? `${r.label} (tap to remove)` : r.label}
            className={cn(
              "press-reaction inline-flex h-11 min-w-0 flex-1 basis-0 select-none items-center justify-center gap-1 rounded-pill border px-1.5 font-sans text-ui-xs font-medium [-webkit-touch-callout:none]",
              mine
                ? "border-coral bg-coral text-on-coral"
                : "border-rule bg-transparent text-pencil hover:bg-sand hover:text-ink",
              !canTap && !mine && "cursor-default",
              !allowed && !mine && "opacity-60",
              busy && "opacity-70",
            )}
          >
            <span aria-hidden="true" className="text-[18px] leading-none">
              {r.emoji}
            </span>
            <Count value={count} />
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
      {formatCount(value)}
    </span>
  );
}

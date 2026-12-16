"use client";

import * as React from "react";
import { IconMoodPlus } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { formatCount } from "@ostracon/shared/format-count";
import {
  ADD_REACTION_LABEL,
  reactionBarSlots,
  reactionSlotLabel,
  type ReactionSlot,
  type ReactionSummary,
} from "@ostracon/shared/reactions";
import { ReactionPicker } from "@/components/ui/reaction-picker";

/** How long a press must last to open Who reacted instead of reacting. */
const LONG_PRESS_MS = 450;

/**
 * A post's reaction bar (F.33, DESIGN.md Reactions): one row that never
 * wraps, even at 320px, spanning the post's width inside its padding. Four
 * equal 44px pills, 4px apart, each an emoji and its count (1.2k from
 * 1,000): the post's top three reactions, then the add button (Tabler
 * mood-plus, "Add a reaction") that opens the picker. With fewer than three
 * kinds used, the starters (🫂 😔 ❤️) fill in as faint dashed pills with no
 * count. Your reaction fills coral-tint with a coral border; when it isn't
 * in the top three you (only you) get a fifth pill for it, just before the
 * add button. The labels (packages/shared/src/reactions.ts) are the
 * accessible names; they never show.
 *
 * Tap your reaction to remove it; tap another to switch to it (one per
 * person per post). With onPeople, a right-click or a long press anywhere
 * on the bar opens Who reacted instead.
 *
 * With `allowed` false (reactions off) counts show but only removing your
 * own works. Without onReact it is display-only.
 */
export function ReactionBar({
  summary,
  onReact,
  onPeople,
  allowed = true,
  busy = false,
  isSensitive = false,
  authorName = null,
  className,
}: {
  summary: ReactionSummary;
  /** A reaction was tapped (in the bar or the picker): the caller toggles it. */
  onReact?: (key: string) => void | Promise<void>;
  /** Opens Who reacted. */
  onPeople?: () => void;
  allowed?: boolean;
  busy?: boolean;
  /** Sensitive: the picker offers Support and Relate only, with a note. */
  isSensitive?: boolean;
  /** For the sensitive note; null on anonymous posts. */
  authorName?: string | null;
  className?: string;
}) {
  const slots = reactionBarSlots(summary);
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set when a long press opened the sheet, so the click that follows is ignored.
  const longPressed = React.useRef(false);

  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  React.useEffect(() => cancel, []);

  const canAdd = !!onReact && !busy && allowed;

  return (
    <>
      <div
        role="group"
        aria-label="Reactions"
        aria-busy={busy || undefined}
        className={cn("flex w-full min-w-0 flex-nowrap items-center gap-1", className)}
        onClickCapture={(e) => {
          if (longPressed.current) {
            longPressed.current = false;
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        onContextMenu={
          onPeople
            ? (e) => {
                e.preventDefault();
                cancel();
                onPeople();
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
                  onPeople();
                }, LONG_PRESS_MS);
              }
            : undefined
        }
        onPointerUp={onPeople ? cancel : undefined}
        onPointerLeave={onPeople ? cancel : undefined}
        onPointerCancel={onPeople ? cancel : undefined}
      >
        {slots.map((slot) => (
          <Pill
            key={slot.key}
            slot={slot}
            canTap={!!onReact && !busy && (allowed || slot.mine)}
            dimmed={!allowed && !slot.mine}
            busy={busy}
            onTap={() => onReact?.(slot.key)}
          />
        ))}
        <button
          type="button"
          onClick={() => canAdd && setPickerOpen(true)}
          aria-disabled={!canAdd || undefined}
          aria-label={ADD_REACTION_LABEL}
          aria-haspopup="dialog"
          title={ADD_REACTION_LABEL}
          className={cn(
            "press-reaction inline-flex h-11 min-w-0 flex-1 basis-0 select-none items-center justify-center rounded-pill border border-rule bg-transparent text-pencil [-webkit-touch-callout:none]",
            canAdd ? "hover:bg-sand hover:text-ink" : "cursor-default",
            !allowed && "opacity-60",
            busy && "opacity-70",
          )}
        >
          <IconMoodPlus size={20} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
      {onReact && (
        // The sheet is portalled, but its clicks still bubble through React
        // to the post card (which opens the post on a click): stop them here.
        <div className="contents" onClick={(e) => e.stopPropagation()}>
        <ReactionPicker
          open={pickerOpen}
          onOpenChange={setPickerOpen}
          current={summary.viewerReaction}
          isSensitive={isSensitive}
          authorName={authorName}
          onPick={(key) => {
            setPickerOpen(false);
            void onReact(key);
          }}
        />
        </div>
      )}
    </>
  );
}

function Pill({
  slot,
  canTap,
  dimmed,
  busy,
  onTap,
}: {
  slot: ReactionSlot;
  canTap: boolean;
  dimmed: boolean;
  busy: boolean;
  onTap: () => void;
}) {
  return (
    <button
      type="button"
      onClick={() => canTap && onTap()}
      aria-disabled={!canTap || undefined}
      aria-pressed={slot.mine}
      aria-label={reactionSlotLabel(slot)}
      title={slot.mine ? `${slot.label} (tap to remove)` : slot.label}
      className={cn(
        "press-reaction inline-flex h-11 min-w-0 flex-1 basis-0 select-none items-center justify-center gap-1 overflow-hidden whitespace-nowrap rounded-pill border px-1 font-sans text-ui-xs font-medium [-webkit-touch-callout:none]",
        slot.mine
          ? "border-coral bg-coral-tint text-ink"
          : slot.starter
            ? "border-dashed border-rule bg-transparent text-pencil"
            : "border-rule bg-transparent text-pencil",
        canTap && !slot.mine && "hover:bg-sand hover:text-ink",
        !canTap && !slot.mine && "cursor-default",
        dimmed && "opacity-60",
        busy && "opacity-70",
      )}
    >
      <span aria-hidden="true" className={cn("shrink-0 text-[18px] leading-none", slot.starter && "opacity-50")}>
        {slot.emoji}
      </span>
      {!slot.starter && <Count value={slot.count} />}
    </button>
  );
}

/** A count that ticks over when it changes (not on first paint). */
function Count({ value }: { value: number }) {
  // Once the count has changed the span keeps the tick class, and keying it
  // by value remounts it (and so replays the tick) on each later change.
  const [prev, setPrev] = React.useState(value);
  const [ticked, setTicked] = React.useState(false);
  if (value !== prev) {
    setPrev(value);
    setTicked(true);
  }
  return (
    <span key={value} className={cn("min-w-0 truncate tabular-nums", ticked && "tick")} aria-hidden="true">
      {formatCount(value)}
    </span>
  );
}

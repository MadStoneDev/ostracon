"use client";

import * as React from "react";

import { cn } from "@/lib/utils";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { reactionGroupsFor, sensitivePickerNote } from "@ostracon/shared/reactions";

/**
 * The reaction picker (F.33): "React", then the groups with small headings
 * and 48px cells; your current reaction is highlighted and tapping it
 * removes it (the caller toggles). A bottom sheet on phones, a centred card
 * from 640px up. On a sensitive post only Support and Relate show, with a
 * note saying why.
 */
export function ReactionPicker({
  open,
  onOpenChange,
  current,
  isSensitive,
  authorName,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: string | null;
  isSensitive: boolean;
  /** For the sensitive note; null on anonymous posts. */
  authorName: string | null;
  onPick: (key: string) => void;
}) {
  const groups = reactionGroupsFor({ isSensitive });
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="React">
        <div className="flex flex-col gap-4 overflow-y-auto px-gutter pb-4 sm:px-6 sm:pb-6">
          {isSensitive && (
            <p className="rounded-card bg-sand px-3 py-2 text-ui-sm text-ink">{sensitivePickerNote(authorName)}</p>
          )}
          {groups.map((group) => (
            <section key={group.id} aria-labelledby={`react-group-${group.id}`} className="flex flex-col gap-1.5">
              <h3 id={`react-group-${group.id}`} className="text-label uppercase text-pencil">
                {group.name}
              </h3>
              <div className="flex flex-wrap gap-1">
                {group.reactions.map((r) => {
                  const mine = r.key === current;
                  return (
                    <button
                      key={r.key}
                      type="button"
                      onClick={() => onPick(r.key)}
                      aria-pressed={mine}
                      aria-label={mine ? `${r.label}, your reaction` : r.label}
                      title={mine ? `${r.label} (tap to remove)` : r.label}
                      className={cn(
                        "press-reaction grid size-12 place-items-center rounded-card border text-[26px] leading-none",
                        mine ? "border-coral bg-coral-tint" : "border-transparent hover:bg-sand",
                      )}
                    >
                      <span aria-hidden="true">{r.emoji}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}

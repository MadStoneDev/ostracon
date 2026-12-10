"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { personName } from "@ostracon/shared/display-name";
import { applyMention, mentionQueryAt, type MentionQuery } from "@ostracon/shared/mentions";
import { useMentionSuggestions, type MentionPerson } from "@/hooks/use-mention-suggestions";

/**
 * @-autocomplete (F.23): after "@" in the composer or a reply box, people
 * to mention (people you follow first), picked with a tap, or the arrow
 * keys and Enter or Tab; Escape closes it.
 */

/** The list itself. Render it inside a `relative` box around the field. */
export function MentionSuggestions({
  id,
  people,
  active,
  onPick,
  placement = "below",
}: {
  id: string;
  people: MentionPerson[];
  active: number;
  onPick: (person: MentionPerson) => void;
  placement?: "above" | "below";
}) {
  if (people.length === 0) return null;
  return (
    <ul
      id={id}
      role="listbox"
      aria-label="People to mention"
      className={cn(
        "absolute left-0 right-0 z-40 max-h-72 overflow-y-auto rounded-card border border-rule bg-sheet p-1 shadow-pop",
        placement === "above" ? "bottom-full mb-1" : "top-full mt-1",
      )}
    >
      {people.map((p, i) => (
        <li
          key={p.id}
          id={`${id}-${i}`}
          role="option"
          aria-selected={i === active}
          // Keep focus in the field.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(p)}
          className={cn(
            "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-1.5",
            i === active ? "bg-sand" : "hover:bg-sand/60",
          )}
        >
          <Avatar src={p.avatarUrl} name={p.username} size="sm" />
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-ui font-medium">{personName(p.displayName, p.username)}</span>
            <span className="truncate text-ui-xs text-pencil">@{p.username}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * For a plain <input> or <textarea>: spread `fieldProps` on it, call
 * `onKeyDown` first in its own key handler (true: the list used the key),
 * and render `list` in a `relative` box around it.
 */
export function useMentionField<T extends HTMLInputElement | HTMLTextAreaElement>(
  value: string,
  setValue: (value: string) => void,
  placement: "above" | "below" = "below",
  /** The field's own ref, when it already has one. */
  existingRef?: React.RefObject<T | null>,
) {
  const ownRef = React.useRef<T>(null);
  const ref = existingRef ?? ownRef;
  const id = React.useId().replace(/:/g, "");
  const listId = `mentions-${id}`;
  const [query, setQuery] = React.useState<MentionQuery | null>(null);
  const [active, setActive] = React.useState(0);
  const [dismissedAt, setDismissedAt] = React.useState<number | null>(null);
  const people = useMentionSuggestions(query?.query ?? null);
  const open = !!query && people.length > 0;

  const update = React.useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const q = mentionQueryAt(el.value, el.selectionStart ?? el.value.length);
    setQuery(q && q.start !== dismissedAt ? q : null);
    if (!q) setDismissedAt(null);
    setActive(0);
  }, [dismissedAt, ref]);

  const pick = (person: MentionPerson) => {
    if (!query) return;
    const next = applyMention(value, query, person.username);
    setValue(next.text);
    setQuery(null);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.cursor, next.cursor);
    });
  };

  const onKeyDown = (e: React.KeyboardEvent<T>): boolean => {
    if (!open) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + step + people.length) % people.length);
      return true;
    }
    if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      pick(people[Math.min(active, people.length - 1)]);
      return true;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setDismissedAt(query!.start);
      setQuery(null);
      return true;
    }
    return false;
  };

  return {
    fieldProps: {
      ref,
      onKeyUp: update,
      onClick: update,
      onInput: update,
      onBlur: () => setQuery(null),
      role: "combobox" as const,
      "aria-autocomplete": "list" as const,
      "aria-expanded": open,
      "aria-controls": open ? listId : undefined,
      "aria-activedescendant": open ? `${listId}-${active}` : undefined,
    },
    onKeyDown,
    list: open ? (
      <MentionSuggestions id={listId} people={people} active={active} onPick={pick} placement={placement} />
    ) : null,
  };
}

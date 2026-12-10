"use client";

import * as React from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $getNodeByKey,
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  COMMAND_PRIORITY_HIGH,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_UP_COMMAND,
  KEY_ENTER_COMMAND,
  KEY_ESCAPE_COMMAND,
  KEY_TAB_COMMAND,
} from "lexical";
import { applyMention, mentionQueryAt, type MentionQuery } from "@ostracon/shared/mentions";
import { useMentionSuggestions, type MentionPerson } from "@/hooks/use-mention-suggestions";
import { MentionSuggestions } from "@/components/feed/mention-suggestions";

type Found = { key: string; q: MentionQuery; top: number; left: number };

/**
 * @-autocomplete in the post editor (F.23): after "@", people to mention
 * appear under the caret; arrows and Enter or Tab pick, Escape closes.
 */
export function MentionPlugin(): React.ReactNode {
  const [editor] = useLexicalComposerContext();
  const [found, setFound] = React.useState<Found | null>(null);
  const [active, setActive] = React.useState(0);
  const dismissed = React.useRef<string | null>(null);
  const people = useMentionSuggestions(found?.q.query ?? null);
  const open = !!found && people.length > 0;
  const id = `mentions-${React.useId().replace(/:/g, "")}`;

  React.useEffect(
    () =>
      editor.registerUpdateListener(({ editorState }) => {
        editorState.read(() => {
          const sel = $getSelection();
          if (!$isRangeSelection(sel) || !sel.isCollapsed()) return setFound(null);
          const node = sel.anchor.getNode();
          if (!$isTextNode(node)) return setFound(null);
          const q = mentionQueryAt(node.getTextContent(), sel.anchor.offset);
          const mark = q ? `${node.getKey()}:${q.start}` : null;
          if (!q || mark === dismissed.current) {
            if (!q) dismissed.current = null;
            return setFound(null);
          }
          const rect = window.getSelection()?.getRangeAt(0)?.getBoundingClientRect();
          setFound({ key: node.getKey(), q, top: (rect?.bottom ?? 0) + 6, left: rect?.left ?? 0 });
          setActive(0);
        });
      }),
    [editor],
  );

  const pick = React.useCallback(
    (person: MentionPerson) => {
      if (!found) return;
      editor.update(() => {
        const node = $getNodeByKey(found.key);
        if (!$isTextNode(node)) return;
        const next = applyMention(node.getTextContent(), found.q, person.username);
        node.setTextContent(next.text);
        node.select(next.cursor, next.cursor);
      });
      setFound(null);
    },
    [editor, found],
  );

  // Keys go to the list while it's open.
  const state = React.useRef({ open, people, active, pick, found });
  React.useLayoutEffect(() => {
    state.current = { open, people, active, pick, found };
  });
  React.useEffect(() => {
    const move = (step: number) => (e: KeyboardEvent | null) => {
      const s = state.current;
      if (!s.open) return false;
      e?.preventDefault();
      setActive((i) => (i + step + s.people.length) % s.people.length);
      return true;
    };
    const choose = (e: KeyboardEvent | null) => {
      const s = state.current;
      if (!s.open) return false;
      e?.preventDefault();
      s.pick(s.people[Math.min(s.active, s.people.length - 1)]);
      return true;
    };
    const close = (e: KeyboardEvent | null) => {
      const s = state.current;
      if (!s.open || !s.found) return false;
      e?.preventDefault();
      dismissed.current = `${s.found.key}:${s.found.q.start}`;
      setFound(null);
      return true;
    };
    const off = [
      editor.registerCommand(KEY_ARROW_DOWN_COMMAND, move(1), COMMAND_PRIORITY_HIGH),
      editor.registerCommand(KEY_ARROW_UP_COMMAND, move(-1), COMMAND_PRIORITY_HIGH),
      editor.registerCommand(KEY_ENTER_COMMAND, choose, COMMAND_PRIORITY_HIGH),
      editor.registerCommand(KEY_TAB_COMMAND, choose, COMMAND_PRIORITY_HIGH),
      editor.registerCommand(KEY_ESCAPE_COMMAND, close, COMMAND_PRIORITY_HIGH),
    ];
    return () => off.forEach((f) => f());
  }, [editor]);

  // Screen readers: the editor is the combobox while the list is open.
  React.useEffect(() => {
    const root = editor.getRootElement();
    if (!root) return;
    if (open) {
      root.setAttribute("aria-controls", id);
      root.setAttribute("aria-activedescendant", `${id}-${active}`);
    } else {
      root.removeAttribute("aria-controls");
      root.removeAttribute("aria-activedescendant");
    }
  }, [editor, open, id, active]);

  if (!open || !found) return null;
  return (
    <div
      className="fixed z-50 w-72 max-w-[calc(100vw-2rem)]"
      style={{ top: found.top, left: Math.min(found.left, window.innerWidth - 300) }}
    >
      <div className="relative">
        <MentionSuggestions id={id} people={people} active={active} onPick={pick} />
      </div>
    </div>
  );
}

/**
 * @-autocomplete in the Write screen and reply boxes (F.23): what to ask the
 * server for as you type, and picking a person. The rules are shared
 * (packages/shared/src/mentions.ts); this ties them to a TextInput's text
 * and selection. Pure, for `node --test`.
 */
import { applyMention, isMentionQuery, mentionQueryAt, type MentionQuery } from "@ostracon/shared/mentions";

export type Selection = { start: number; end: number };

/** Typing pause before asking for suggestions. */
export const MENTION_DEBOUNCE_MS = 150;

/** The @-word being typed at the cursor (a collapsed selection only), or null. */
export function activeMention(text: string, selection: Selection | null | undefined): MentionQuery | null {
  const at = selection ? selection.end : text.length;
  if (selection && selection.start !== selection.end) return null;
  const q = mentionQueryAt(text, at);
  return q && isMentionQuery(q.query) ? q : null;
}

/** The path to ask: GET /api/mentions?q=… */
export function mentionPath(query: string): string {
  return `/api/mentions?q=${encodeURIComponent(query)}`;
}

/** Pick a person: the new text and where the cursor goes. */
export function pickMention(text: string, q: MentionQuery, username: string): { text: string; selection: Selection } {
  const next = applyMention(text, q, username);
  return { text: next.text, selection: { start: next.cursor, end: next.cursor } };
}

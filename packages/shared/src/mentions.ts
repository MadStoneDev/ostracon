/**
 * @mentions (F.23). "@handle" in a post or comment links to that profile
 * (coral-ink), the composer and reply boxes suggest people as you type, and
 * the server notifies the people mentioned (POST /api/posts, comments:
 * docs/api.md). A handle is 3 to 30 letters, numbers or underscores
 * (usernames.ts), not preceded by a letter, number or underscore, so an
 * email address isn't a mention. Import-free for `node --test`.
 */

/** At most this many people are notified per post or comment. */
export const MAX_MENTIONS = 20;

const HANDLE = "[A-Za-z0-9_]{3,30}";
// The @ must start the text or follow something that isn't part of a word
// (or an email address: letters, numbers, _ . - +); the handle must end there.
const MENTION_RE = new RegExp(`(^|[^A-Za-z0-9_.+\\-@&])@(${HANDLE})(?![A-Za-z0-9_])`, "g");

export type TextSegment = { type: "text"; text: string } | { type: "mention"; text: string; username: string };

/** Split plain text into text and mentions, in order. */
export function splitMentions(text: string): TextSegment[] {
  const out: TextSegment[] = [];
  if (!text) return out;
  let last = 0;
  MENTION_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MENTION_RE.exec(text))) {
    const at = m.index + m[1].length;
    if (at > last) out.push({ type: "text", text: text.slice(last, at) });
    out.push({ type: "mention", text: `@${m[2]}`, username: m[2] });
    last = at + 1 + m[2].length;
    // The lookbehind character is consumed: step back so "@a @b" finds both.
    MENTION_RE.lastIndex = last;
  }
  if (last < text.length) out.push({ type: "text", text: text.slice(last) });
  return out;
}

/** Post HTML (or plain text) to the text a reader sees, for finding mentions. */
export function mentionText(htmlOrText: string): string {
  return (htmlOrText ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|h[1-6]|blockquote|pre)>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

/** The handles mentioned, lowercase, once each, in order, at most MAX_MENTIONS. */
export function extractMentions(htmlOrText: string): string[] {
  const seen = new Set<string>();
  for (const s of splitMentions(mentionText(htmlOrText))) {
    if (s.type === "mention") seen.add(s.username.toLowerCase());
    if (seen.size >= MAX_MENTIONS) break;
  }
  return [...seen];
}

/** Handles in the new text that weren't in the old (an edit notifies only those). */
export function newMentions(before: string | null | undefined, after: string): string[] {
  const old = new Set(extractMentions(before ?? ""));
  return extractMentions(after).filter((h) => !old.has(h));
}

/** The @-word being typed just before the cursor, for suggestions. */
export type MentionQuery = { start: number; end: number; query: string };

/**
 * If the text just before `cursor` is "@" plus up to 30 handle characters
 * (at the start or after a space or punctuation), the query and where it
 * sits; otherwise null. "@" alone gives an empty query (show suggestions).
 */
export function mentionQueryAt(text: string, cursor: number): MentionQuery | null {
  const upto = text.slice(0, Math.max(0, Math.min(cursor, text.length)));
  const m = /(^|[^A-Za-z0-9_.+\-@&])@([A-Za-z0-9_]{0,30})$/.exec(upto);
  if (!m) return null;
  const start = upto.length - m[2].length - 1;
  // The rest of the word after the cursor belongs to it too.
  const after = /^[A-Za-z0-9_]*/.exec(text.slice(upto.length))?.[0] ?? "";
  return { start, end: upto.length + after.length, query: m[2] };
}

/** Put "@handle " in place of the query; returns the new text and cursor. */
export function applyMention(text: string, q: MentionQuery, username: string): { text: string; cursor: number } {
  const before = text.slice(0, q.start);
  const rest = text.slice(q.end);
  const insert = `@${username}${rest.startsWith(" ") ? "" : " "}`;
  return { text: before + insert + rest, cursor: before.length + insert.length + (rest.startsWith(" ") ? 1 : 0) };
}

/** A query worth asking the server about (letters typed, or just "@"). */
export function isMentionQuery(query: string): boolean {
  return /^[A-Za-z0-9_]{0,30}$/.test(query);
}

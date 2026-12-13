/**
 * The composer's formatting (F.27). You type, or the bar above the keyboard
 * inserts, the web editor's markdown shortcuts: **bold**, _italic_ (or
 * *italic*), ~~strikethrough~~, `code`, and ||spoiler||. Posting turns them
 * into the HTML the website's editor makes (<strong>, <em>, <s>, <code>, in
 * <p> with <br>), so a post looks the same in both; spoilers stay as their
 * `||` text, as on the web. Editing a post turns its HTML back into the
 * same marks. A backslash keeps a mark as a plain character (\*). Pure, for
 * `node --test`.
 */

import { formatMarker, type PostFormat } from "@ostracon/shared/rich-text";
import { parseHtml, type Block, type Inline } from "./html.ts";

type Mark = "bold" | "italic" | "strike";

// The editor theme's class names (apps/web/src/lib/editor-theme.ts), which
// the server's sanitiser keeps.
const OPEN: Record<Mark, string> = {
  bold: '<strong class="font-bold">',
  italic: '<em class="font-italic">',
  strike: "<s>",
};
const CLOSE: Record<Mark, string> = { bold: "</strong>", italic: "</em>", strike: "</s>" };
const CODE_OPEN = '<code class="font-mono bg-gray-100 dark:bg-gray-800 px-1 py-0.5 rounded">';

const ESCAPABLE = "\\*_~`|";

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const isSpace = (ch: string | undefined) => ch === undefined || /\s/.test(ch);
const isWord = (ch: string | undefined) => ch !== undefined && /[\p{L}\p{N}]/u.test(ch);

type Delim = { text: string; marks: Mark[] };

// Longest first, so *** isn't read as ** then *.
const DELIMS: Delim[] = [
  { text: "***", marks: ["bold", "italic"] },
  { text: "___", marks: ["bold", "italic"] },
  { text: "**", marks: ["bold"] },
  { text: "__", marks: ["bold"] },
  { text: "~~", marks: ["strike"] },
  { text: "*", marks: ["italic"] },
  { text: "_", marks: ["italic"] },
];

/** Where `d` closes, from `from`: not escaped, not in code, right after a non-space. */
function findCloser(s: string, from: number, d: string): number {
  const ch = d[0];
  let j = from;
  while (j < s.length) {
    if (s[j] === "\\" && j + 1 < s.length && ESCAPABLE.includes(s[j + 1])) {
      j += 2;
      continue;
    }
    if (s[j] === "`") {
      const end = s.indexOf("`", j + 1);
      if (end > j) {
        j = end + 1;
        continue;
      }
    }
    if (s.startsWith(d, j) && !isSpace(s[j - 1])) {
      // The whole run of this character must be the delimiter (so `*` doesn't close on `**`)
      // unless it's longer and we're the tail of it (a***b***: bold+italic handled above).
      let runEnd = j;
      while (s[runEnd] === ch) runEnd++;
      const runLen = runEnd - j;
      const underscore = ch === "_";
      if (runLen === d.length && !(underscore && isWord(s[runEnd]))) return j;
      j = runEnd;
      continue;
    }
    j++;
  }
  return -1;
}

/** One line of the composer's text as inline HTML. */
function inlineHtml(s: string): string {
  let out = "";
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === "\\" && i + 1 < s.length && ESCAPABLE.includes(s[i + 1])) {
      out += escapeHtml(s[i + 1]);
      i += 2;
      continue;
    }
    if (ch === "`") {
      const end = s.indexOf("`", i + 1);
      if (end > i + 1) {
        out += `${CODE_OPEN}${escapeHtml(s.slice(i + 1, end))}</code>`;
        i = end + 1;
        continue;
      }
    }
    let matched = false;
    if (ch === "*" || ch === "_" || ch === "~") {
      // A run of the same character is one delimiter (or none).
      let runEnd = i;
      while (s[runEnd] === ch) runEnd++;
      const run = s.slice(i, runEnd);
      const d = DELIMS.find((x) => x.text === run);
      const opensHere = d && !isSpace(s[runEnd]) && !(ch === "_" && isWord(s[i - 1]));
      if (d && opensHere) {
        const close = findCloser(s, runEnd + 1, d.text);
        if (close > runEnd) {
          const inner = inlineHtml(s.slice(runEnd, close));
          out += d.marks.map((m) => OPEN[m]).join("") + inner + [...d.marks].reverse().map((m) => CLOSE[m]).join("");
          i = close + d.text.length;
          matched = true;
        }
      }
      if (!matched) {
        out += escapeHtml(run);
        i = runEnd;
        continue;
      }
      continue;
    }
    out += escapeHtml(ch);
    i++;
  }
  return out;
}

/**
 * The composer's text as editor HTML: blank lines start paragraphs, single
 * newlines are <br>, marks become tags. Everything else is escaped (the
 * server sanitises too).
 */
export function markdownToHtml(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.replace(/^\n+|\n+$/g, ""))
    .filter((p) => p.trim().length > 0)
    .map((p) => `<p>${p.split("\n").map(inlineHtml).join("<br>")}</p>`)
    .join("");
}

// ---------------------------------------------------------------------------
// HTML back to the composer's text (editing a post or a draft)

const MD_OPEN: Record<Mark, string> = { bold: "**", italic: "*", strike: "~~" };
const ORDER: Mark[] = ["bold", "italic", "strike"];

function marksOf(r: Inline): Mark[] {
  return ORDER.filter((m) => (m === "bold" ? r.bold : m === "italic" ? r.italic : r.strike));
}

/** A plain character that would read as a mark gets a backslash. */
function escapeMd(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/[*`]/g, (m) => `\\${m}`)
    .replace(/~~/g, "\\~\\~")
    .replace(/_/g, (m, at: number, all: string) => (isWord(all[at - 1]) && isWord(all[at + 1]) ? m : `\\${m}`));
}

function inlinesToMarkdown(runs: Inline[]): string {
  // Words and spaces, each with its marks: marks open just before a word and
  // close just after one, so no mark ever starts or ends on a space.
  const chunks: { text: string; marks: Mark[]; code: boolean; space: boolean }[] = [];
  for (const r of runs) {
    const marks = marksOf(r);
    if (r.code && !r.text.includes("`") && r.text.trim()) {
      chunks.push({ text: r.text, marks, code: true, space: false });
      continue;
    }
    for (const part of r.text.split(/(\s+)/)) {
      if (part) chunks.push({ text: part, marks, code: false, space: /^\s+$/.test(part) });
    }
  }
  let out = "";
  const stack: Mark[] = [];
  const closeUntil = (keep: Mark[]) => {
    const k = stack.findIndex((m) => !keep.includes(m));
    if (k === -1) return;
    while (stack.length > k) out += MD_OPEN[stack.pop()!];
  };
  chunks.forEach((c, idx) => {
    if (c.space) {
      const next = chunks.slice(idx + 1).find((x) => !x.space);
      closeUntil(next ? next.marks : []);
      out += c.text;
      return;
    }
    closeUntil(c.marks);
    for (const m of ORDER) {
      if (c.marks.includes(m) && !stack.includes(m)) {
        stack.push(m);
        out += MD_OPEN[m];
      }
    }
    out += c.code ? `\`${c.text}\`` : escapeMd(c.text);
  });
  closeUntil([]);
  return out;
}

function blockToMarkdown(b: Block): string {
  switch (b.type) {
    case "paragraph":
    case "heading":
      return inlinesToMarkdown(b.inlines);
    case "quote":
      return b.blocks.map(blockToMarkdown).filter(Boolean).join("\n\n");
    case "list":
      return b.items.map((it) => `• ${inlinesToMarkdown(it)}`).join("\n");
    case "code":
      return b.text;
    case "rule":
      return "";
  }
}

/** A post's HTML as the composer's text, with its marks (the reverse of markdownToHtml). */
export function htmlToMarkdown(html: string | null | undefined): string {
  return parseHtml(html).map(blockToMarkdown).filter(Boolean).join("\n\n");
}

// ---------------------------------------------------------------------------
// The formatting bar

export type Selection = { start: number; end: number };

/**
 * Bold, italic, strikethrough or spoiler on the selection: wraps it in the
 * marks (or, with nothing selected, puts the caret between a pair), and
 * takes them off again when the selection is already wrapped. The caret or
 * selection stays on the same words.
 */
export function applyFormat(text: string, sel: Selection, format: PostFormat): { text: string; selection: Selection } {
  const mark = formatMarker(format);
  const start = Math.max(0, Math.min(sel.start, sel.end, text.length));
  const end = Math.min(text.length, Math.max(sel.start, sel.end));
  const n = mark.length;
  // Already wrapped (the marks just outside the selection): unwrap.
  if (start >= n && text.slice(start - n, start) === mark && text.slice(end, end + n) === mark) {
    return {
      text: text.slice(0, start - n) + text.slice(start, end) + text.slice(end + n),
      selection: { start: start - n, end: end - n },
    };
  }
  // The selection includes its marks: unwrap.
  const picked = text.slice(start, end);
  if (picked.length >= 2 * n + 1 && picked.startsWith(mark) && picked.endsWith(mark)) {
    const inner = picked.slice(n, picked.length - n);
    return { text: text.slice(0, start) + inner + text.slice(end), selection: { start, end: start + inner.length } };
  }
  // Marks can't start or end on a space: keep spaces at the edges outside them.
  const lead = picked.length - picked.trimStart().length;
  const trail = picked.length - picked.trimEnd().length;
  const core = picked.trim();
  if (!core) {
    return { text: text.slice(0, start) + mark + mark + text.slice(end), selection: { start: start + n, end: start + n } };
  }
  const a = start + lead;
  const b = end - trail;
  return {
    text: text.slice(0, a) + mark + core + mark + text.slice(b),
    selection: { start: a + n, end: b + n },
  };
}

/**
 * Post HTML (the web editor's sanitised output) to blocks the app can render
 * with <Text>, and the composer's plain text to HTML. Pure, for `node --test`.
 *
 * The server sanitises to the editor's tags (p, br, strong/b, em/i, u, s,
 * code, a, h1–h3, ul/ol/li, blockquote, pre, hr, span); anything else is
 * read as plain text. No HTML is ever executed: this is a tiny tokenizer,
 * not a DOM.
 */

import { spoilerPattern } from "@ostracon/shared/rich-text";

export type Marks = {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  href?: string;
};

export type Inline = { text: string } & Marks & {
  /** Part of a `||spoiler||` (F.27): runs with the same number are one spoiler. Set by withSpoilers. */
  spoiler?: number;
};

export type Block =
  | { type: "paragraph"; inlines: Inline[] }
  | { type: "heading"; level: 1 | 2 | 3; inlines: Inline[] }
  | { type: "quote"; blocks: Block[] }
  | { type: "list"; ordered: boolean; items: Inline[][] }
  | { type: "code"; text: string }
  | { type: "rule" };

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

type Token = { kind: "open" | "close" | "self"; tag: string; attrs: Record<string, string> } | { kind: "text"; text: string };

function tokenize(html: string): Token[] {
  const out: Token[] = [];
  const re = /<\/?([a-zA-Z][a-zA-Z0-9]*)([^>]*)>|<!--[\s\S]*?-->|([^<]+)|(<)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (m[3] !== undefined) out.push({ kind: "text", text: decodeEntities(m[3]) });
    else if (m[4] !== undefined) out.push({ kind: "text", text: "<" });
    else if (m[1]) {
      const tag = m[1].toLowerCase();
      const raw = m[2] ?? "";
      const attrs: Record<string, string> = {};
      const ar = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
      let a: RegExpExecArray | null;
      while ((a = ar.exec(raw))) attrs[a[1].toLowerCase()] = decodeEntities(a[3] ?? a[4] ?? a[5] ?? "");
      const closing = m[0].startsWith("</");
      const selfClosing = /\/\s*$/.test(raw) || tag === "br" || tag === "hr" || tag === "img";
      out.push({ kind: closing ? "close" : selfClosing ? "self" : "open", tag, attrs });
    }
  }
  return out;
}

/** Only web links; anything else (javascript:, data:) is dropped. */
export function safeHref(href: string | undefined): string | undefined {
  if (!href) return undefined;
  const h = href.trim();
  return /^(https?:\/\/|mailto:)/i.test(h) ? h : undefined;
}

const BLOCK_TAGS = new Set(["p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "ul", "ol", "li", "pre", "hr"]);

/** Parse post HTML into blocks. */
export function parseHtml(html: string | null | undefined): Block[] {
  const tokens = tokenize(html ?? "");
  let i = 0;

  function parseBlocks(until: string | null): Block[] {
    const blocks: Block[] = [];
    let loose: Inline[] = [];
    const flushLoose = () => {
      const trimmed = trimInlines(loose);
      if (trimmed.length) blocks.push({ type: "paragraph", inlines: trimmed });
      loose = [];
    };
    while (i < tokens.length) {
      const t = tokens[i];
      if (t.kind === "close" && t.tag === until) {
        i++;
        break;
      }
      if (t.kind === "close" && BLOCK_TAGS.has(t.tag)) {
        // A stray closing block tag: skip it.
        i++;
        continue;
      }
      if ((t.kind === "open" || t.kind === "self") && BLOCK_TAGS.has(t.tag)) {
        flushLoose();
        i++;
        if (t.tag === "hr") blocks.push({ type: "rule" });
        else if (t.tag === "p" || t.tag === "div" || t.tag === "li") {
          const inl = trimInlines(parseInlines(t.tag, {}));
          if (inl.length) blocks.push({ type: "paragraph", inlines: inl });
        } else if (/^h[1-6]$/.test(t.tag)) {
          const level = Math.min(3, Number(t.tag[1])) as 1 | 2 | 3;
          const inl = trimInlines(parseInlines(t.tag, {}));
          if (inl.length) blocks.push({ type: "heading", level, inlines: inl });
        } else if (t.tag === "blockquote") {
          const inner = parseBlocks("blockquote");
          if (inner.length) blocks.push({ type: "quote", blocks: inner });
        } else if (t.tag === "ul" || t.tag === "ol") {
          blocks.push({ type: "list", ordered: t.tag === "ol", items: parseList(t.tag) });
        } else if (t.tag === "pre") {
          blocks.push({ type: "code", text: plainUntil("pre") });
        }
        continue;
      }
      loose.push(...parseInlineToken({}));
    }
    flushLoose();
    return blocks;
  }

  function parseList(tag: string): Inline[][] {
    const items: Inline[][] = [];
    while (i < tokens.length) {
      const t = tokens[i];
      if (t.kind === "close" && t.tag === tag) {
        i++;
        break;
      }
      if (t.kind === "open" && t.tag === "li") {
        i++;
        const inl = trimInlines(parseInlines("li", {}));
        items.push(inl);
        continue;
      }
      if (t.kind === "open" && (t.tag === "ul" || t.tag === "ol")) {
        // Nested list: flatten its items into this one.
        i++;
        items.push(...parseList(t.tag));
        continue;
      }
      i++;
    }
    return items.filter((it) => it.length);
  }

  function plainUntil(tag: string): string {
    let text = "";
    while (i < tokens.length) {
      const t = tokens[i++];
      if (t.kind === "close" && t.tag === tag) break;
      if (t.kind === "text") text += t.text;
      else if (t.kind === "self" && t.tag === "br") text += "\n";
    }
    return text.replace(/^\n+|\n+$/g, "");
  }

  /** Inline content until the closing `tag`. */
  function parseInlines(tag: string, marks: Marks): Inline[] {
    const out: Inline[] = [];
    while (i < tokens.length) {
      const t = tokens[i];
      if (t.kind === "close" && t.tag === tag) {
        i++;
        break;
      }
      if (tag === "li" && (t.kind === "open" || t.kind === "close") && (t.tag === "p" || t.tag === "div")) {
        // The editor wraps list items in <p>: read them as lines of the item.
        i++;
        if (t.kind === "close") out.push({ text: "\n", ...marks });
        continue;
      }
      if ((t.kind === "open" || t.kind === "self") && BLOCK_TAGS.has(t.tag)) {
        if (t.tag === "ul" || t.tag === "ol") {
          // A list inside an li: read its items as lines.
          i++;
          for (const item of parseList(t.tag)) out.push({ text: "\n", ...marks }, ...item);
          continue;
        }
        break; // a block starts: end this run (unclosed inline parent)
      }
      if (t.kind === "close" && BLOCK_TAGS.has(t.tag)) break;
      out.push(...parseInlineToken(marks));
    }
    return out;
  }

  function parseInlineToken(marks: Marks): Inline[] {
    const t = tokens[i++];
    if (t.kind === "text") return t.text ? [{ text: t.text, ...marks }] : [];
    if (t.kind === "self") return t.tag === "br" ? [{ text: "\n", ...marks }] : [];
    if (t.kind === "close") return [];
    const next: Marks = { ...marks };
    switch (t.tag) {
      case "strong":
      case "b":
        next.bold = true;
        break;
      case "em":
      case "i":
        next.italic = true;
        break;
      case "u":
        next.underline = true;
        break;
      case "s":
      case "del":
      case "strike":
        next.strike = true;
        break;
      case "code":
        next.code = true;
        break;
      case "a": {
        const href = safeHref(t.attrs.href);
        if (href) next.href = href;
        break;
      }
      default:
        break;
    }
    return parseInlines(t.tag, next);
  }

  return parseBlocks(null);
}

/** Collapse whitespace like HTML does, keeping <br> newlines. */
function trimInlines(inlines: Inline[]): Inline[] {
  const merged: Inline[] = [];
  for (const run of inlines) {
    const text = run.code ? run.text : run.text.replace(/[ \t\r\n\f]+/g, (ws) => (ws.includes("\n") && run.text === "\n" ? "\n" : " "));
    if (!text) continue;
    const prev = merged[merged.length - 1];
    if (prev && sameMarks(prev, run)) prev.text += text;
    else merged.push({ ...run, text });
  }
  if (merged.length) {
    merged[0].text = merged[0].text.replace(/^[ \n]+/, "");
    const last = merged[merged.length - 1];
    last.text = last.text.replace(/[ \n]+$/, "");
  }
  return merged.filter((r) => r.text.length > 0);
}

function sameMarks(a: Marks, b: Marks): boolean {
  return !!a.bold === !!b.bold && !!a.italic === !!b.italic && !!a.underline === !!b.underline && !!a.strike === !!b.strike && !!a.code === !!b.code && a.href === b.href;
}

/**
 * `||spoiler||` text in a paragraph's runs, as the web reads it
 * (packages/shared/src/rich-text.ts): the bars come off and the runs inside
 * get a spoiler number, so a spoiler can span bold and plain words.
 */
export function withSpoilers(runs: Inline[]): Inline[] {
  const full = runs.map((r) => r.text).join("");
  if (!full.includes("||")) return runs;
  const re = spoilerPattern();
  // Per character: -1 dropped (a bar), 0 plain, n > 0 in spoiler n.
  const tag = new Array<number>(full.length).fill(0);
  let n = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(full))) {
    n += 1;
    const start = m.index;
    const end = start + m[0].length;
    tag[start] = tag[start + 1] = tag[end - 2] = tag[end - 1] = -1;
    for (let k = start + 2; k < end - 2; k++) tag[k] = n;
  }
  if (n === 0) return runs;
  const out: Inline[] = [];
  let at = 0;
  for (const r of runs) {
    let piece = "";
    let pieceTag = 0;
    const flush = () => {
      if (!piece) return;
      const { spoiler: _old, ...marks } = r;
      void _old;
      out.push(pieceTag > 0 ? { ...marks, text: piece, spoiler: pieceTag } : { ...marks, text: piece });
      piece = "";
    };
    for (let k = 0; k < r.text.length; k++, at++) {
      const t = tag[at];
      if (t === -1) continue;
      if (piece && t !== pieceTag) flush();
      pieceTag = t;
      piece += r.text[k];
    }
    flush();
  }
  return out;
}

/** Plain text of some blocks (previews, accessibility, search highlights). */
export function blocksToText(blocks: Block[]): string {
  const lines: string[] = [];
  for (const b of blocks) {
    if (b.type === "paragraph" || b.type === "heading") lines.push(b.inlines.map((r) => r.text).join(""));
    else if (b.type === "quote") lines.push(blocksToText(b.blocks));
    else if (b.type === "list") lines.push(b.items.map((it) => `• ${it.map((r) => r.text).join("")}`).join("\n"));
    else if (b.type === "code") lines.push(b.text);
  }
  return lines.join("\n\n");
}

export function htmlToText(html: string | null | undefined): string {
  return blocksToText(parseHtml(html));
}

/**
 * The first blocks of a post for the feed, up to about `maxChars`, and
 * whether anything was cut.
 */
export function previewBlocks(blocks: Block[], maxChars = 420): { blocks: Block[]; truncated: boolean } {
  const out: Block[] = [];
  let used = 0;
  for (const b of blocks) {
    const len = blocksToText([b]).length;
    if (used + len <= maxChars || out.length === 0) {
      if (used + len > maxChars && (b.type === "paragraph" || b.type === "heading")) {
        out.push({ ...b, inlines: cutInlines(b.inlines, maxChars - used) });
        return { blocks: out, truncated: true };
      }
      out.push(b);
      used += len;
    } else {
      return { blocks: out, truncated: true };
    }
  }
  return { blocks: out, truncated: false };
}

function cutInlines(inlines: Inline[], max: number): Inline[] {
  const out: Inline[] = [];
  let left = Math.max(40, max);
  for (const r of inlines) {
    if (r.text.length <= left) {
      out.push(r);
      left -= r.text.length;
    } else {
      const cut = r.text.slice(0, left).replace(/\s+\S*$/, "");
      out.push({ ...r, text: `${cut}…` });
      break;
    }
  }
  return out;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * The composer's plain text as editor HTML: blank lines start paragraphs,
 * single newlines are <br>. Everything is escaped (the server sanitises too).
 */
export function textToHtml(text: string): string {
  const paras = text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.replace(/^\n+|\n+$/g, ""))
    .filter((p) => p.trim().length > 0);
  return paras.map((p) => `<p>${p.split("\n").map(escapeHtml).join("<br>")}</p>`).join("");
}

/** Words in some text (the story word count counts the same way). */
export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Profile bios: a small, safe subset of Markdown.
 *
 *   **bold**   *italic* or _italic_   ~~strikethrough~~
 *   [label](https://…) and bare https:// links
 *   line breaks, and empty lines between paragraphs (at most one in a row)
 *
 * No images, headings or HTML: `sanitiseBio` (the server, before saving)
 * takes them out, and `parseBio` never produces them, so a bio written
 * straight to the table still renders as text. Both apps render the parsed
 * tree with their own text components; links open outside the app with
 * rel="nofollow ugc noopener" (BIO_LINK_REL).
 *
 * Pure, no dependencies, for both apps and `node --test`.
 */

/** The longest bio, as typed (formatting marks count). */
export const MAX_BIO_LENGTH = 500;

/** rel for links in bios (user-generated, not endorsed). */
export const BIO_LINK_REL = "nofollow ugc noopener";

/** What the edit screens show under the field. */
export const BIO_FORMAT_HINT = "**bold**, *italic*, ~~strikethrough~~ and [links](https://…)";

export type BioInline =
  | { type: "text"; text: string }
  | { type: "bold"; children: BioInline[] }
  | { type: "italic"; children: BioInline[] }
  | { type: "strike"; children: BioInline[] }
  | { type: "link"; href: string; children: BioInline[] };

/** One line of a bio; an empty array is an empty line. */
export type BioLine = BioInline[];

type Style = "bold" | "italic" | "strike";

const ESCAPABLE = new Set(["\\", "*", "_", "~", "[", "]", "(", ")"]);
const MAX_URL_LENGTH = 500;

/** An http(s) link we'll render, normalised; null for anything else. */
export function safeBioHref(raw: string): string | null {
  const value = raw.trim();
  if (!value || value.length > MAX_URL_LENGTH || /[\s<>"]/.test(value)) return null;
  if (!/^https?:\/\//i.test(value)) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname || url.username || url.password) {
    return null;
  }
  return url.href;
}

function isSpace(ch: string | undefined): boolean {
  return ch === undefined || /\s/.test(ch);
}

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && /[\p{L}\p{N}]/u.test(ch);
}

/** Where `delim` closes the span opened just before `from`, or -1. */
function findCloser(text: string, from: number, delim: string): number {
  if (isSpace(text[from])) return -1;
  for (let j = from; j < text.length; j++) {
    const ch = text[j];
    if (ch === "\\" && ESCAPABLE.has(text[j + 1] ?? "")) {
      j++;
      continue;
    }
    // Skip over a link's [label](url): its marks are its own.
    if (ch === "[") {
      const link = matchLink(text, j);
      if (link) {
        j += link.length - 1;
        continue;
      }
    }
    if (!text.startsWith(delim, j) || j === from) continue;
    // A lone * : step over ** (bold inside italic).
    if (delim === "*" && text[j + 1] === "*") {
      j++;
      continue;
    }
    if (isSpace(text[j - 1])) continue;
    if (delim === "_" && isWordChar(text[j + 1])) continue;
    return j;
  }
  return -1;
}

function matchLink(text: string, at: number): { length: number; label: string; href: string } | null {
  const m = /^\[([^\[\]\n]{1,200})\]\(([^()\s]{1,500})\)/.exec(text.slice(at));
  if (!m) return null;
  const href = safeBioHref(m[2]);
  if (!href) return null;
  return { length: m[0].length, label: m[1], href };
}

const BARE_URL = /^https?:\/\/[^\s<>"]+/i;

function matchBareUrl(text: string, at: number): { length: number; href: string; label: string } | null {
  if (at > 0 && !/[\s(]/.test(text[at - 1])) return null;
  const m = BARE_URL.exec(text.slice(at));
  if (!m) return null;
  let raw = m[0];
  // Leave sentence punctuation (and an unmatched closing bracket) outside the link.
  while (/[.,;:!?'")\]*_~]$/.test(raw)) {
    if (raw.endsWith(")") && (raw.match(/\(/g)?.length ?? 0) >= (raw.match(/\)/g)?.length ?? 0)) break;
    raw = raw.slice(0, -1);
  }
  const href = safeBioHref(raw);
  return href ? { length: raw.length, href, label: raw } : null;
}

function pushText(out: BioInline[], text: string) {
  if (!text) return;
  const last = out[out.length - 1];
  if (last && last.type === "text") last.text += text;
  else out.push({ type: "text", text });
}

function parseInline(text: string, open: ReadonlySet<Style>, inLink: boolean): BioInline[] {
  const out: BioInline[] = [];
  let buf = "";
  let i = 0;
  const flush = () => {
    pushText(out, buf);
    buf = "";
  };

  while (i < text.length) {
    const ch = text[i];

    if (ch === "\\" && ESCAPABLE.has(text[i + 1] ?? "")) {
      buf += text[i + 1];
      i += 2;
      continue;
    }

    if (!inLink && ch === "[") {
      const link = matchLink(text, i);
      if (link) {
        flush();
        out.push({ type: "link", href: link.href, children: parseInline(link.label, open, true) });
        i += link.length;
        continue;
      }
    }

    if (!inLink && (ch === "h" || ch === "H")) {
      const bare = matchBareUrl(text, i);
      if (bare) {
        flush();
        out.push({ type: "link", href: bare.href, children: [{ type: "text", text: bare.label }] });
        i += bare.length;
        continue;
      }
    }

    let matched = false;
    for (const [delim, style] of [["**", "bold"], ["~~", "strike"], ["*", "italic"], ["_", "italic"]] as const) {
      if (!text.startsWith(delim, i) || open.has(style)) continue;
      if (delim === "_" && isWordChar(text[i - 1])) continue;
      const start = i + delim.length;
      const close = findCloser(text, start, delim);
      if (close <= start) continue;
      flush();
      const next = new Set(open);
      next.add(style);
      out.push({ type: style, children: parseInline(text.slice(start, close), next, inLink) });
      i = close + delim.length;
      matched = true;
      break;
    }
    if (matched) continue;

    buf += ch;
    i++;
  }
  flush();
  return out;
}

/**
 * The bio as lines of formatted text. Runs of empty lines count as one,
 * and empty lines at the start or end are dropped.
 */
export function parseBio(bio: string | null | undefined): BioLine[] {
  if (!bio) return [];
  const lines = bio.replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/\s+$/, ""));
  const out: BioLine[] = [];
  for (const line of lines) {
    const empty = line.trim() === "";
    if (empty && (out.length === 0 || out[out.length - 1].length === 0)) continue;
    out.push(empty ? [] : parseInline(line, new Set(), false));
  }
  while (out.length && out[out.length - 1].length === 0) out.pop();
  return out;
}

function inlineText(nodes: BioInline[]): string {
  return nodes.map((n) => (n.type === "text" ? n.text : inlineText(n.children))).join("");
}

/** The bio without its marks, on one line (lists, search results, previews). */
export function bioPlainText(bio: string | null | undefined): string {
  return parseBio(bio)
    .filter((line) => line.length)
    .map(inlineText)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Every link in a bio (tests, and moderation). */
export function bioLinks(bio: string | null | undefined): string[] {
  const out: string[] = [];
  const walk = (nodes: BioInline[]) => {
    for (const n of nodes) {
      if (n.type === "link") out.push(n.href);
      if (n.type !== "text") walk(n.children);
    }
  };
  for (const line of parseBio(bio)) walk(line);
  return out;
}

const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/**
 * What the server stores: HTML (tags, comments, script and style blocks)
 * removed, images reduced to their alt text, heading and rule marks taken
 * off, control characters dropped, trailing spaces trimmed, and at most one
 * empty line in a row. Formatting marks and links are kept as typed.
 */
export function sanitiseBio(raw: string): string {
  let s = raw.replace(/\r\n?/g, "\n");
  s = s
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\/?[a-zA-Z][^>]*>/g, "")
    .replace(/<![^>]*>/g, "");
  // Entities back to the characters they stand for (the bio is plain text).
  s = s.replace(/&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z]{2,6});/gi, (whole, code: string) => {
    const c = code.toLowerCase();
    if (c.startsWith("#x")) return safeChar(parseInt(c.slice(2), 16)) ?? whole;
    if (c.startsWith("#")) return safeChar(parseInt(c.slice(1), 10)) ?? whole;
    return NAMED_ENTITIES[c] ?? whole;
  });
  // Tags revealed by decoding are text, but take out any that now look like markup.
  s = s.replace(/<\/?[a-zA-Z][^>]*>/g, "");
  // Images: keep the alt text.
  s = s.replace(/!\[([^\]\n]*)\]\([^)\n]*\)/g, "$1");
  // Headings, block quotes and rules: drop the marks.
  s = s
    .split("\n")
    .map((line) =>
      line
        .replace(/^[ \t]{0,3}#{1,6}(?=[ \t]|$)[ \t]*/, "")
        .replace(/^[ \t]{0,3}(?:>[ \t]?)+/, "")
        .replace(/^[ \t]{0,3}(?:[-*_=][ \t]*){3,}$/, ""),
    )
    .join("\n");
  // Control characters (keep newlines; tabs become spaces).
  s = s.replace(/\t/g, " ").replace(/[\u0000-\u0009\u000B-\u001F\u007F\u200B-\u200F\u2028-\u202E\u2060-\u2064\uFEFF]/g, "");
  s = s
    .split("\n")
    .map((line) => line.replace(/\s+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return s;
}

function safeChar(code: number): string | null {
  if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return null;
  return String.fromCodePoint(code);
}

/**
 * Check and clean a bio from a form or the API: null clears it. Too long
 * is measured as typed (MAX_BIO_LENGTH characters).
 */
export function checkBio(raw: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined || raw === "") return { ok: true, value: null };
  if (typeof raw !== "string") return { ok: false, error: "Bio must be text" };
  if ([...raw].length > MAX_BIO_LENGTH) return { ok: false, error: `Bio must be ${MAX_BIO_LENGTH} characters or less` };
  const value = sanitiseBio(raw);
  return { ok: true, value: value || null };
}

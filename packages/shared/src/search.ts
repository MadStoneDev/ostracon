/**
 * Search (Search.dc.html): the tabs, the words searched for, highlighting
 * the matched words and excerpts around them. Import-free for
 * `node --test`; safe in the browser.
 */

export const SEARCH_TABS = [
  { value: "all", label: "All" },
  { value: "people", label: "People" },
  { value: "posts", label: "Posts" },
  { value: "stories", label: "Stories" },
  { value: "communities", label: "Communities" },
  { value: "tags", label: "Tags" },
] as const;

export type SearchTab = (typeof SEARCH_TABS)[number]["value"];

/** How many of each kind "All" shows. */
export const SEARCH_ALL_LIMIT = 3;
/** How many a single tab shows. */
export const SEARCH_TAB_LIMIT = 20;
/** Longest query we search for. */
export const SEARCH_MAX_QUERY = 100;

/** A tab from the URL; the old "users" is People; anything else is All. */
export function parseSearchTab(raw: string | null | undefined): SearchTab {
  if (raw === "users") return "people";
  return SEARCH_TABS.some((t) => t.value === raw) ? (raw as SearchTab) : "all";
}

/** The query, tidied: trimmed, spaces collapsed, at most 100 characters, "#" dropped from a tag. */
export function normaliseQuery(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\s+/g, " ").trim().replace(/^#/, "").slice(0, SEARCH_MAX_QUERY).trim();
}

/**
 * The query as an ILIKE pattern. Characters that mean something to LIKE
 * (% _ \\ *) or to PostgREST's or() syntax (, ( ) ") become "_", which
 * matches any one character: a little broad, never broken.
 */
export function ilikePattern(query: string): string {
  return `%${query.replace(/[\\%_*,()"]/g, "_")}%`;
}

/** The words to highlight: the whole query and each word of two or more letters, longest first. */
export function searchTerms(query: string): string[] {
  const q = normaliseQuery(query).toLowerCase();
  if (!q) return [];
  const words = q.split(" ").filter((w) => w.length >= 2);
  return [...new Set([q, ...words])].sort((a, b) => b.length - a.length);
}

export type HighlightPart = { text: string; match: boolean };

/** Split text into matched and unmatched parts (case-insensitive). */
export function highlightParts(text: string, query: string): HighlightPart[] {
  const terms = searchTerms(query);
  if (!text) return [];
  if (terms.length === 0) return [{ text, match: false }];
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(${terms.map(escape).join("|")})`, "gi");
  const parts: HighlightPart[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const start = m.index ?? 0;
    if (start > last) parts.push({ text: text.slice(last, start), match: false });
    parts.push({ text: m[0], match: true });
    last = start + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), match: false });
  return parts;
}

/** Plain text from post HTML: tags dropped, common entities decoded, spaces collapsed. */
export function htmlToPlainText(html: string | null | undefined): string {
  return (html ?? "")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/blockquote)[^>]*>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * About `max` characters of text around the first match, with "…" where
 * it was cut, so the matched words are always in view.
 */
export function excerptAround(text: string, query: string, max = 160): string {
  const plain = text.replace(/\s+/g, " ").trim();
  if (plain.length <= max) return plain;
  const lower = plain.toLowerCase();
  let at = -1;
  for (const term of searchTerms(query)) {
    at = lower.indexOf(term);
    if (at >= 0) break;
  }
  if (at < 0) return `${plain.slice(0, max).trimEnd()}…`;
  let start = Math.max(0, at - Math.floor(max / 3));
  const end = Math.min(plain.length, start + max);
  start = Math.max(0, end - max);
  // Start and end on word boundaries.
  if (start > 0) {
    const space = plain.indexOf(" ", start);
    if (space > 0 && space < at) start = space + 1;
  }
  let slice = plain.slice(start, end);
  if (end < plain.length) {
    const space = slice.lastIndexOf(" ");
    if (space > slice.length * 0.7) slice = slice.slice(0, space);
  }
  return `${start > 0 ? "…" : ""}${slice.trim()}${end < plain.length ? "…" : ""}`;
}

// ---------------------------------------------------------------------------
// Wording the web and the app both show (Search.dc.html).

export const SEARCH_PLACEHOLDER = "Search people, posts, stories, communities and tags";
export const SEARCH_PROMPT = "Search for people, posts, stories, communities and tags.";
export const SEARCH_PRIVACY_NOTE =
  "Search hides people you've muted or blocked, your blocked tags, and NSFW unless you've opted in.";

/** No results: "Nothing found for “lamp”." or "… in People." */
export function nothingFound(query: string, tab: SearchTab): string {
  const label = tab === "all" ? null : SEARCH_TABS.find((t) => t.value === tab)?.label;
  return `Nothing found for “${query}”${label ? ` in ${label}` : ""}.`;
}

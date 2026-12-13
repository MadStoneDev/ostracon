/**
 * Post formatting both apps share (F.27). Posts are stored as the web
 * editor's HTML (Lexical, apps/web/src/components/feed/post-editor.tsx):
 * <strong> bold, <em> italic, <s> strikethrough and <code> inline code, in
 * <p> paragraphs with <br> line breaks. Spoilers are not a tag: they are the
 * literal text `||like this||`, which the readers (the web's
 * html-content-renderer.tsx, the app's HtmlContent) hide until tapped.
 * Headings, lists and links aren't offered by either composer (the server's
 * sanitiser drops link addresses). Import-free for `node --test`.
 */

/** The formatting bar, in order: the web's toolbar and the app's bar above the keyboard. */
export const POST_FORMATS = [
  { key: "bold", label: "Bold", marker: "**" },
  { key: "italic", label: "Italic", marker: "_" },
  { key: "strike", label: "Strikethrough", marker: "~~" },
  { key: "spoiler", label: "Spoiler", marker: "||" },
] as const;

export type PostFormat = (typeof POST_FORMATS)[number]["key"];

export function formatMarker(format: PostFormat): string {
  return POST_FORMATS.find((f) => f.key === format)!.marker;
}

/**
 * `||spoiler||`: two bars, text that doesn't start with a line break and has
 * no bar in it, two bars. The same on the web (which runs it over the
 * HTML) and in the app (over the text of a paragraph).
 */
export const SPOILER_SOURCE = "\\|\\|([^|\\n][^|]*?)\\|\\|";

/** A fresh global RegExp for SPOILER_SOURCE (a shared /g regex keeps lastIndex). */
export function spoilerPattern(): RegExp {
  return new RegExp(SPOILER_SOURCE, "g");
}

/** Text in plain and spoiler parts, the bars taken off ("a ||b|| c" → a, b (spoiler), c). */
export function splitSpoilers(text: string): { text: string; spoiler: boolean }[] {
  const out: { text: string; spoiler: boolean }[] = [];
  const re = spoilerPattern();
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), spoiler: false });
    out.push({ text: m[1], spoiler: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), spoiler: false });
  return out;
}

/** How a hidden spoiler is announced, and the hint to reveal it. */
export const SPOILER_COPY = {
  hidden: "Spoiler",
  revealHint: "Tap to reveal",
  hideHint: "Tap to hide",
} as const;

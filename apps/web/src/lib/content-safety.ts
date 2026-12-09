/**
 * Self-harm check for posts and comments. Reuses the DM term list
 * (packages/shared/src/dm-safety-terms.ts) and classifier, but only its
 * self-harm verdict: posts and comments are never blocked here. A match still
 * publishes; the author sees crisis resources and staff get a top-priority
 * flag. Import-free (the classifier is passed in) for `node --test`.
 */

type Classifier = (text: string | null | undefined) => { selfHarm: boolean };

// Inline tags are removed without a gap ("di<b>e</b>" reads "die"); every
// other tag becomes a space so paragraphs don't run together.
const INLINE_TAG =
  /<\/?(?:b|i|u|s|em|strong|span|code|mark|small|sub|sup)(?:\s[^>]*)?>/gi;
const ANY_TAG = /<[^>]*>/g;

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** Plain text of post or comment HTML, for matching (not for display). */
export function htmlToPlainText(html: string | null | undefined): string {
  if (!html) return "";
  return html
    .replace(INLINE_TAG, "")
    .replace(ANY_TAG, " ")
    .replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, code: string) => {
      const lower = code.toLowerCase();
      if (lower.startsWith("#x")) {
        return safeCodePoint(parseInt(lower.slice(2), 16)) ?? match;
      }
      if (lower.startsWith("#")) {
        return safeCodePoint(parseInt(lower.slice(1), 10)) ?? match;
      }
      return ENTITIES[lower] ?? match;
    })
    .replace(/\s+/g, " ")
    .trim();
}

function safeCodePoint(n: number): string | null {
  if (!Number.isFinite(n) || n < 0 || n > 0x10ffff) return null;
  return String.fromCodePoint(n);
}

/**
 * True if any of the given texts (HTML allowed) contains self-harm language.
 * Pass the title and the body separately so they aren't joined into a false
 * phrase.
 */
export function hasSelfHarmLanguage(
  classify: Classifier,
  ...texts: (string | null | undefined)[]
): boolean {
  return texts.some((text) => classify(htmlToPlainText(text)).selfHarm);
}

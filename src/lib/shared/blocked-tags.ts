// Copied from the web app (ostracon/src/lib/tags/blocked-tags.ts). Keep in step with it.
/**
 * Terms that can't be used as custom tags: the explicit sexual tags removed
 * from the curated list (see supabase/baseline/000_baseline.sql) and close
 * variants. Edit the lists here; nothing else needs to change. The post form
 * checks as you type, and the server (src/lib/server/posts.ts) checks again.
 *
 * Matching ignores case, accents, spaces and punctuation, and common letter
 * swaps (0→o, 1→i, 3→e, 4→a, 5→s, 7→t, @→a, $→s), so "Non-Con", "non con",
 * "n0ncon" and "NONCON!" are all the same term. Import-free for `node --test`.
 */

/** Blocked when the whole tag is one of these (after normalising). */
export const BLOCKED_TAG_EXACT: readonly string[] = [
  // Non-con / dub-con ("non-con" also covers "noncon", "non con"...)
  "non-con",
  "non consent",
  "cnc",
  "dub-con",
  // BDSM and kink descriptors
  "bdsm",
  "dom/sub",
  "dominant submissive",
  "rough sex",
  "praise kink",
  "degradation",
  "degradation kink",
  "humiliation kink",
  "dead dove",
  "kink",
  "kinky",
];

/**
 * Blocked when the tag contains one of these anywhere (after normalising).
 * Keep these distinctive, so ordinary words aren't caught.
 */
export const BLOCKED_TAG_CONTAINS: readonly string[] = [
  "bdsm",
  "noncon", // also catches "nonconsent", "nonconsensual"; "nonconform" is allowed below
  "dubcon",
  "dubiousconsent",
  "consensualnonconsent",
  "deaddove",
  "roughsex",
  "praisekink",
  "degradationkink",
  "rapeplay",
  "rapefantasy",
];

/** Normalised words that contain a blocked fragment but are fine. */
export const ALLOWED_TAG_WORDS: readonly string[] = ["nonconform", "nonconformist", "nonconformity"];

const LEET: Record<string, string> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "@": "a",
  $: "s",
  "!": "i",
};

/** Lowercase, no accents, letter swaps undone, letters and digits only. */
export function normaliseTagTerm(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[013457@$!]/g, (c) => LEET[c] ?? c)
    .replace(/[^a-z0-9]/g, "");
}

const EXACT = new Set(BLOCKED_TAG_EXACT.map(normaliseTagTerm));
const CONTAINS = BLOCKED_TAG_CONTAINS.map(normaliseTagTerm);
const ALLOWED = ALLOWED_TAG_WORDS.map(normaliseTagTerm);

/** True if the tag can't be used. */
export function isBlockedTag(tag: string): boolean {
  const n = normaliseTagTerm(tag);
  if (!n) return false;
  // A trailing plural "s" doesn't make a different tag.
  const forms = n.endsWith("s") && n.length > 3 ? [n, n.slice(0, -1)] : [n];
  for (const f of forms) {
    if (EXACT.has(f)) return true;
    if (ALLOWED.some((a) => f.startsWith(a))) continue;
    if (CONTAINS.some((c) => f.includes(c))) return true;
  }
  return false;
}

/** The message shown when a tag is refused. */
export function blockedTagMessage(tag: string): string {
  return `"${tag.trim()}" can't be used as a tag on Ostracon. Explicit sexual tags aren't allowed; mark the post NSFW and add a content warning instead.`;
}

export const MAX_CUSTOM_TAG_LENGTH = 30;

/**
 * A custom tag as typed, cleaned for storing: trimmed, inner spaces
 * collapsed. Returns an error for blocked, empty, too long or odd tags.
 */
export function checkCustomTag(
  input: unknown,
): { ok: true; tag: string } | { ok: false; error: string } {
  if (typeof input !== "string") return { ok: false, error: "Tag must be text" };
  const tag = input.trim().replace(/^#+/, "").replace(/\s+/g, " ").trim();
  if (tag.length < 2) return { ok: false, error: "Tags need at least 2 characters" };
  if (tag.length > MAX_CUSTOM_TAG_LENGTH) {
    return { ok: false, error: `Tags must be ${MAX_CUSTOM_TAG_LENGTH} characters or less` };
  }
  if (!/^[\p{L}\p{N}][\p{L}\p{N} '&/-]*$/u.test(tag)) {
    return {
      ok: false,
      error: "Tags can use letters, numbers, spaces, hyphens, apostrophes, & and /",
    };
  }
  if (isBlockedTag(tag)) return { ok: false, error: blockedTagMessage(tag) };
  return { ok: true, tag };
}

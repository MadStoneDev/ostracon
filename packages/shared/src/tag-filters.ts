/**
 * Settings › Blocked & muted tags, on the web and in the app: each tag is
 * shown, collapsed behind a tap (settings.content_tag_mutelist) or hidden
 * everywhere (settings.content_tag_blocklist). Both lists hold tag slugs
 * (supabase/migrations/008_feeds.sql viewer_filtered_tag_ids). Pure.
 */

export type TagMode = "allow" | "mute" | "block";

export const TAG_MODE_OPTIONS: readonly { value: TagMode; label: string }[] = [
  { value: "allow", label: "Show" },
  { value: "mute", label: "Collapse" },
  { value: "block", label: "Hide" },
];

export type TagCategory = "trigger" | "kink" | "theme";

/** The sensitive tag categories, in order. The app never shows "kink". */
export const TAG_CATEGORY_ORDER: readonly TagCategory[] = ["trigger", "kink", "theme"];

export const TAG_CATEGORY_LABELS: Record<TagCategory, string> = {
  trigger: "Content warnings",
  kink: "Kinks & adult content",
  theme: "Themes",
};

export const TAG_CATEGORY_DESC: Record<TagCategory, string> = {
  trigger: "Readers can hide or collapse these when they might be harmful.",
  kink: "Discovery descriptors for adult content. Block to hide, mute to collapse.",
  theme: "Mood and story shape — collapse is enough for most folks.",
};

export const TAG_FILTERS = {
  intro: "Show a tag, collapse posts with it behind a tap, or hide them everywhere, search included.",
  otherTitle: "Other tags",
  otherDesc: "Any other tag. Collapse puts posts behind a tap; Hide keeps them out everywhere, search included.",
  addLabel: "Add a tag",
  addPlaceholder: "e.g. spiders",
  add: "Add",
  none: "None yet.",
  loading: "Loading tags…",
  noSensitive: "No sensitive tags set up yet.",
  modeAria: (tag: string) => `${tag}: show, collapse or hide`,
} as const;

/** A tag's slug, as the database makes them: "Late Night" → "late-night". */
export function tagSlug(input: string): string {
  return input
    .trim()
    .replace(/^#+/, "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function tagModeFor(slug: string, blocklist: readonly string[], mutelist: readonly string[]): TagMode {
  if (blocklist.includes(slug)) return "block";
  if (mutelist.includes(slug)) return "mute";
  return "allow";
}

/** Both lists after setting one tag's mode ("allow" takes it off both). */
export function withTagMode(
  slug: string,
  mode: TagMode,
  blocklist: readonly string[],
  mutelist: readonly string[],
): { blocklist: string[]; mutelist: string[] } {
  const nextBlock = blocklist.filter((s) => s !== slug);
  const nextMute = mutelist.filter((s) => s !== slug);
  if (mode === "block") nextBlock.push(slug);
  if (mode === "mute") nextMute.push(slug);
  return { blocklist: nextBlock, mutelist: nextMute };
}

/** Why a typed tag can't be added, or null. */
export function addTagError(input: string, blocklist: readonly string[], mutelist: readonly string[]): string | null {
  if (!input.trim().replace(/^#+/, "")) return "Type a tag.";
  if (input.trim().length > 50) return "Tags are 50 characters at most.";
  const slug = tagSlug(input);
  if (!slug) return "Use letters or numbers.";
  if (blocklist.includes(slug) || mutelist.includes(slug)) return "That's already on the list.";
  return null;
}

/** Slugs on either list that aren't in `known` (the tags typed in, not picked from the categories). */
export function otherFilteredTags(known: ReadonlySet<string>, blocklist: readonly string[], mutelist: readonly string[]): string[] {
  return [...new Set([...blocklist, ...mutelist])].filter((s) => !known.has(s));
}

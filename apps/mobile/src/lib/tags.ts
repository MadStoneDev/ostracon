/**
 * "No explicit tags anywhere" in the app (store builds): adult tag
 * categories and the web's blocked terms are dropped from anything the app
 * shows, whatever the account's NSFW setting. Pure.
 */
import { isBlockedTag } from "@ostracon/shared/blocked-tags";

/** tags.category values that are explicit (the web hides "kink" without the opt-in). */
export const EXPLICIT_TAG_CATEGORIES = new Set(["kink", "explicit", "nsfw"]);

export function isExplicitTag(tag: { tag: string; category?: string | null }): boolean {
  if (tag.category && EXPLICIT_TAG_CATEGORIES.has(tag.category.toLowerCase())) return true;
  return isBlockedTag(tag.tag);
}

export function appSafeTags<T extends { tag: string; category?: string | null }>(tags: readonly T[]): T[] {
  return tags.filter((t) => !isExplicitTag(t));
}

import type { SupabaseClient } from "@supabase/supabase-js";

export type TagFilterResult = {
  blockedIds: Set<string>;
  mutedIds: Set<string>;
  muteLabelsByPost: Map<string, string[]>;
};

/**
 * Given candidate fragment ids and a user's tag filters, return the ids to
 * drop from feeds (blocklist) and the ids that should be collapsed behind a
 * "Show anyway" warning (mutelist), along with the matched labels for UX.
 *
 * Filters are tag slugs; the tag table's `slug` column is authoritative.
 * If both lists are empty, returns empty sets (caller can skip the query).
 */
export async function resolveTagFilters(
  supabase: SupabaseClient,
  fragmentIds: string[],
  blocklist: string[],
  mutelist: string[],
): Promise<TagFilterResult> {
  const empty: TagFilterResult = {
    blockedIds: new Set(),
    mutedIds: new Set(),
    muteLabelsByPost: new Map(),
  };
  if (fragmentIds.length === 0) return empty;
  if (blocklist.length === 0 && mutelist.length === 0) return empty;

  const slugs = Array.from(new Set([...blocklist, ...mutelist]));

  const { data } = await supabase
    .from("fragments_tags")
    .select("fragment_id, tags!inner(slug, tag)")
    .in("fragment_id", fragmentIds)
    .in("tags.slug", slugs);

  if (!data) return empty;

  const blocked = new Set(blocklist);
  const muted = new Set(mutelist);
  const blockedIds = new Set<string>();
  const mutedIds = new Set<string>();
  const muteLabelsByPost = new Map<string, string[]>();

  for (const row of data as Array<{
    fragment_id: string;
    tags: { slug: string; tag: string } | { slug: string; tag: string }[] | null;
  }>) {
    const tagRel = Array.isArray(row.tags) ? row.tags[0] : row.tags;
    if (!tagRel) continue;
    if (blocked.has(tagRel.slug)) {
      blockedIds.add(row.fragment_id);
    } else if (muted.has(tagRel.slug)) {
      mutedIds.add(row.fragment_id);
      const list = muteLabelsByPost.get(row.fragment_id) ?? [];
      if (!list.includes(tagRel.tag)) list.push(tagRel.tag);
      muteLabelsByPost.set(row.fragment_id, list);
    }
  }

  // Blocked always wins — remove from muted
  for (const id of blockedIds) {
    mutedIds.delete(id);
    muteLabelsByPost.delete(id);
  }

  return { blockedIds, mutedIds, muteLabelsByPost };
}

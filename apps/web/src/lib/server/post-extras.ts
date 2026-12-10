import type { SupabaseClient } from "@supabase/supabase-js";
import { extrasFromRow, type PostExtras, type PostExtrasRow } from "@ostracon/shared/post-extras";

/**
 * Post card extras (packages/shared/src/post-extras.ts): read as the viewer
 * through fragment_post_extras() (migration 022), so row-level security
 * decides what they can see, and a quoted original that's removed, hidden or
 * blocked comes back as not available. Server only.
 */

export type { PostExtras };

/** By post id. Missing or unreadable posts are absent; never throws. */
export async function loadPostExtras(
  supabase: SupabaseClient,
  ids: string[],
): Promise<Map<string, PostExtras>> {
  const out = new Map<string, PostExtras>();
  if (ids.length === 0) return out;
  const { data, error } = await supabase.rpc("fragment_post_extras", { p_fragment_ids: ids });
  if (error) {
    // Before migration 022 runs: cards just go without.
    console.error("[post-extras] failed:", error.message);
    return out;
  }
  for (const r of (data ?? []) as PostExtrasRow[]) out.set(r.fragment_id, extrasFromRow(r));
  return out;
}

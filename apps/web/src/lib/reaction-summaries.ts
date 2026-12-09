import type { SupabaseClient } from "@supabase/supabase-js";
import {
  normaliseReactionSummary,
  reactionSetFor,
  emptyReactionSummary,
  type ReactionSummary,
} from "@ostracon/shared/reactions";

/**
 * Reaction summaries for posts (counts in each post's current set and the
 * viewer's reaction), from fragment_reaction_summaries() (migration 010).
 * Works with any Supabase client acting as the viewer: browser, server or
 * API. Posts the viewer can't see are left out. Never throws.
 */
export async function loadReactionSummaries(
  supabase: SupabaseClient,
  fragmentIds: string[],
): Promise<Record<string, ReactionSummary>> {
  const out: Record<string, ReactionSummary> = {};
  const ids = [...new Set(fragmentIds.filter(Boolean))];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase.rpc("fragment_reaction_summaries", {
      p_fragment_ids: ids.slice(i, i + 200),
    });
    if (error) {
      console.error("[reactions] summaries failed:", error);
      continue;
    }
    for (const row of (data ?? []) as {
      fragment_id: string;
      reaction_set: string;
      counts: unknown;
      viewer_reaction: string | null;
    }[]) {
      out[row.fragment_id] = normaliseReactionSummary(row);
    }
  }
  return out;
}

/** The summary to show before one has loaded (no counts yet). */
export function placeholderReactionSummary(post: {
  postType?: string | null;
  isNsfw?: boolean | null;
}): ReactionSummary {
  return emptyReactionSummary(reactionSetFor(post));
}

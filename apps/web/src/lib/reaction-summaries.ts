import type { SupabaseClient } from "@supabase/supabase-js";
import {
  emptyReactionSummary,
  normaliseReactionSummary,
  type ReactionSummary,
} from "@ostracon/shared/reactions";

/**
 * Reaction summaries for posts (the total, the top four, the viewer's
 * reaction and its count), from fragment_reaction_summaries() (migration 029). Works with
 * any Supabase client acting as the viewer: browser, server or API. Posts
 * the viewer can't see are left out. Never throws.
 */
export async function loadReactionSummaries(
  supabase: SupabaseClient,
  fragmentIds: string[],
): Promise<Record<string, ReactionSummary>> {
  const out: Record<string, ReactionSummary> = {};
  for (const [id, row] of Object.entries(await loadReactionRows(supabase, fragmentIds))) {
    out[id] = row.reactions;
  }
  return out;
}

type ReactionRows = Record<string, { reactions: ReactionSummary; isSensitive: boolean }>;

/** The same, with whether each post is sensitive. */
export async function loadReactionRows(supabase: SupabaseClient, fragmentIds: string[]): Promise<ReactionRows> {
  return (await readReactionRows(supabase, fragmentIds)).rows;
}

/** The same, and whether any of it couldn't be read. */
export async function readReactionRows(
  supabase: SupabaseClient,
  fragmentIds: string[],
): Promise<{ rows: ReactionRows; failed: boolean }> {
  const out: ReactionRows = {};
  let failed = false;
  const ids = [...new Set(fragmentIds.filter(Boolean))];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase.rpc("fragment_reaction_summaries", {
      p_fragment_ids: ids.slice(i, i + 200),
    });
    if (error) {
      console.error("[reactions] summaries failed:", error);
      failed = true;
      continue;
    }
    for (const row of (data ?? []) as {
      fragment_id: string;
      is_sensitive: boolean | null;
      total: number | null;
      top: unknown;
      viewer_reaction: string | null;
      viewer_count: number | null;
    }[]) {
      out[row.fragment_id] = { reactions: normaliseReactionSummary(row), isSensitive: !!row.is_sensitive };
    }
  }
  return { rows: out, failed };
}

/** The summary to show before one has loaded (no reactions yet). */
export function placeholderReactionSummary(): ReactionSummary {
  return emptyReactionSummary();
}

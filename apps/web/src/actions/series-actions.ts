"use server";

import { createClient } from "@/utils/supabase/server";
import { actionWriter } from "@/lib/server/action-auth";
import { getThread, listMyThreads, ownNextPart, setThreadFollow, threadFollowState } from "@/lib/server/series";
import {
  nextSeriesPart,
  orderSeriesParts,
  seriesNeighbours,
  showsAddPart,
  type SeriesNeighbour,
  type SeriesThread,
  type ThreadSummary,
} from "@ostracon/shared/series";

/** Your threads for Write's "Add to a thread", newest first (F.39). */
export async function listMyThreadsAction(): Promise<ThreadSummary[]> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  try {
    return await listMyThreads({ userId: user.id, supabase });
  } catch (error) {
    console.error("[series] threads:", error);
    return [];
  }
}

export type SeriesSibling = SeriesNeighbour;

export type SeriesContext = {
  slug: string;
  title: string;
  authorId: string;
  /** Does the viewer follow this story? null: they can't (own story, signed out). */
  following: boolean | null;
  total: number;
  position: number | null;
  prev: SeriesSibling | null;
  next: SeriesSibling | null;
  /** Your own latest part: "Add part N" shows, with this N (F.39). Else null. */
  addPart: number | null;
};

/** The thread around a post (the post page's "Part 2 · 5 posts" box). */
export async function getSeriesContext(fragmentId: string): Promise<SeriesContext | null> {
  const supabase = await createClient();
  const { data: current } = await supabase
    .from("fragments")
    .select("user_id, series_slug, series_title, series_position")
    .eq("id", fragmentId)
    .single();
  if (!current?.series_slug || !current.series_title) return null;

  const { data: siblings } = await supabase
    .from("fragments")
    .select("id, title, series_position, published_at, created_at")
    .eq("user_id", current.user_id)
    .eq("series_slug", current.series_slug)
    .is("deleted_at", null)
    .eq("is_draft", false);
  if (!siblings) return null;

  const ordered = orderSeriesParts(siblings);
  const { prev, next } = seriesNeighbours(ordered, fragmentId);
  const { data: { user } } = await supabase.auth.getUser();
  const latestMine = showsAddPart({
    viewerId: user?.id,
    authorId: current.user_id,
    postId: fragmentId,
    orderedIds: ordered.map((p) => p.id),
  });

  return {
    slug: current.series_slug,
    title: current.series_title,
    authorId: current.user_id,
    following: await threadFollowState({ userId: user?.id ?? null, supabase }, current.user_id, current.series_slug),
    total: ordered.length,
    position: current.series_position,
    prev,
    next,
    addPart: latestMine
      ? ((await ownNextPart({ userId: user!.id, supabase }, current.series_slug)) ?? nextSeriesPart(ordered.map((p) => p.series_position)))
      : null,
  };
}

/** One thread for /profile/:username/series/:slug (src/lib/server/series.ts). */
export async function getThreadByUser(authorId: string, slug: string): Promise<SeriesThread | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return getThread({ userId: user?.id ?? null, supabase }, authorId, slug);
}

/**
 * Follow or unfollow a quick thread. Followers get a push when the next post
 * goes live (src/lib/push/events.ts, pushNewChapter).
 */
export async function setStoryFollow(
  authorId: string,
  slug: string,
  follow: boolean,
): Promise<{ success: boolean; error?: string; following?: boolean }> {
  const caller = await actionWriter();
  if ("error" in caller) return { success: false, error: caller.error };
  const { ctx } = caller;
  const result = await setThreadFollow(ctx, authorId, slug, follow);
  return result.success ? { success: true, following: result.following } : { success: false, error: result.error };
}

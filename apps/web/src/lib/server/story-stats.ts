import { createAdminClient } from "@/utils/supabase/admin";
import { perkRefusal } from "@/lib/server/entitlements";
import { failure, type WriteFailure } from "@/lib/server/write-auth";
import type { StoryStats } from "@ostracon/shared/story-stats";

/**
 * Story stats (Ostracon+, G.1), for the story's author only. The counts come
 * from story_stats() (migration 035), which gives null for anything under 5,
 * so a small number never reaches the server, let alone the page. There are
 * none for posts outside stories. Server only.
 */
export async function getStoryStats(
  userId: string,
  storyId: string,
): Promise<{ success: true; stats: StoryStats } | (WriteFailure & { code?: string })> {
  const refused = await perkRefusal(userId, "stats");
  if (refused) return refused;
  const { data, error } = await createAdminClient().rpc("story_stats", { p_story_id: storyId, p_user_id: userId });
  if (error) {
    console.error("[story-stats]", error);
    return failure("Couldn't load the stats. Please try again.", 500);
  }
  // Not a story, or someone else's.
  if (!data) return failure("Story not found", 404);
  return { success: true, stats: data as StoryStats };
}

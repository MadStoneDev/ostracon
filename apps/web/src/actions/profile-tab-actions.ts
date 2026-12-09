"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import { listReacted } from "@/lib/server/profile-tabs";
import { fetchPostsByIdsWithInteractions, fetchUserProfilesByIds } from "@/utils/supabase/fetch-supabase";
import type { Database } from "../../database.types";
import type { ReactionSummary } from "@ostracon/shared/reactions";

type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type Fragment = Database["public"]["Tables"]["fragments"]["Row"] & {
  reactions?: ReactionSummary;
  commentCount?: number;
  userCommented?: boolean;
};

export type ReactedFeedPage = {
  posts: Fragment[];
  userProfiles: Record<string, Profile>;
  nextCursor: string | null;
};

/**
 * A page of the Reacted tab for the signed-in user: posts they reacted to,
 * newest reaction first (my_reacted_posts, migration 020; the same list as
 * GET /api/me/reacted), with the posts and their authors loaded.
 */
export async function loadReactedPage(cursor: string | null, limit = 20): Promise<ReactedFeedPage> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { posts: [], userProfiles: {}, nextCursor: null };

  const page = await listReacted(supabase as unknown as SupabaseClient, { cursor, limit });
  const posts = await fetchPostsByIdsWithInteractions(
    page.items.map((i) => i.postId),
    user.id,
  );
  const userProfiles = await fetchUserProfilesByIds(
    [...new Set(posts.map((p) => p.user_id).filter((id): id is string => !!id))],
  );
  return { posts, userProfiles, nextCursor: page.nextCursor };
}

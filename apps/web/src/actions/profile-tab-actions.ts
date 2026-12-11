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
 * A page of a Reacted tab: posts reacted to, newest reaction first, with
 * the posts and their authors loaded. Yours (my_reacted_posts, as GET
 * /api/me/reacted), or with `userId` someone else's
 * (profile_reacted_posts, migration 024, as GET /api/users/:id/reacted):
 * empty unless they show it and you can see their profile.
 */
export async function loadReactedPage(cursor: string | null, limit = 20, userId?: string | null): Promise<ReactedFeedPage> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { posts: [], userProfiles: {}, nextCursor: null };

  const page = await listReacted(supabase as unknown as SupabaseClient, {
    cursor,
    limit,
    userId: userId && userId !== user.id ? userId : undefined,
  });
  const posts = await fetchPostsByIdsWithInteractions(
    page.items.map((i) => i.postId),
    user.id,
  );
  const userProfiles = await fetchUserProfilesByIds(
    [...new Set(posts.map((p) => p.user_id).filter((id): id is string => !!id))],
  );
  return { posts, userProfiles, nextCursor: page.nextCursor };
}

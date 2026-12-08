"use server";

import { createClient } from "@/utils/supabase/server";
import { Database } from "../../../database.types";
import { LIKE_REACTION_TYPE_ID } from "@/lib/reactions";
import { myAnonymousPostIds } from "@/lib/server/post-owner";

type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type Fragment = Database["public"]["Tables"]["fragments"]["Row"];

// Enhanced type to include interaction data
type EnhancedFragment = Fragment & {
  likeCount: number;
  commentCount: number;
  userLiked: boolean;
  userCommented: boolean;
};

export async function fetchCurrentUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

export async function fetchUserSettings() {
  const user = await fetchCurrentUser();

  if (!user) {
    return null;
  }

  const userId = user.id;

  const supabase = await createClient();
  // Settings and date of birth live in the owner-only profile_private table.
  // Date of birth is merged into settings so the NSFW age gate (post page) can
  // read settings.date_of_birth. No row yet means default settings.
  // The NSFW opt-in is profile_private.show_nsfw (server-only since
  // migration 007); it's also given as allow_sensitive_content for older
  // readers of these settings.
  const { data: privateProfile } = await supabase
    .from("profile_private")
    .select("settings, date_of_birth, show_nsfw")
    .eq("user_id", userId)
    .maybeSingle();

  return {
    settings: {
      ...((privateProfile?.settings as Record<string, unknown> | null) ?? {}),
      date_of_birth: privateProfile?.date_of_birth ?? null,
      show_nsfw: !!privateProfile?.show_nsfw,
      allow_sensitive_content: !!privateProfile?.show_nsfw,
    },
  };
}

export async function fetchProfileByUsername(username: string) {
  const supabase = await createClient();

  const { data: user } = await supabase
    .from("profiles")
    .select()
    .eq("username", username)
    .single();

  return user;
}

export async function fetchProfileById(userId: string) {
  if (!userId) return null;

  const supabase = await createClient();

  const { data: user } = await supabase
    .from("profiles")
    .select()
    .eq("id", userId)
    .single();

  return user ?? null;
}

// Helper function to fetch interaction data for posts
async function fetchInteractionData(postIds: string[], currentUserId?: string) {
  const supabase = await createClient();

  // 1. Fetch all likes for these posts
  const { data: allLikes } = await supabase
    .from("fragment_reactions")
    .select("fragment_id, user_id")
    .eq("type", LIKE_REACTION_TYPE_ID)
    .in("fragment_id", postIds);

  // 2. Fetch all comments for these posts
  const { data: allComments } = await supabase
    .from("fragment_comments")
    .select("fragment_id, user_id")
    .in("fragment_id", postIds);

  // Process the results manually in JavaScript

  // Count likes per post
  const likeCountMap: Record<string, number> = {};
  const userLikedMap: Record<string, boolean> = {};

  if (allLikes && allLikes.length > 0) {
    for (const like of allLikes) {
      if (like.fragment_id) {
        // Increment like count
        likeCountMap[like.fragment_id] =
          (likeCountMap[like.fragment_id] || 0) + 1;

        // Check if current user liked this post
        if (currentUserId && like.user_id === currentUserId) {
          userLikedMap[like.fragment_id] = true;
        }
      }
    }
  }

  // Count comments per post
  const commentCountMap: Record<string, number> = {};
  const userCommentedMap: Record<string, boolean> = {};

  if (allComments && allComments.length > 0) {
    // Track which posts we've already seen this user comment on
    const userCommentedPosts = new Set<string>();

    for (const comment of allComments) {
      if (comment.fragment_id) {
        // Increment comment count
        commentCountMap[comment.fragment_id] =
          (commentCountMap[comment.fragment_id] || 0) + 1;

        // Check if current user commented on this post (but only count once per post)
        if (
          currentUserId &&
          comment.user_id === currentUserId &&
          !userCommentedPosts.has(comment.fragment_id)
        ) {
          userCommentedMap[comment.fragment_id] = true;
          userCommentedPosts.add(comment.fragment_id);
        }
      }
    }
  }

  return {
    likeCountMap,
    commentCountMap,
    userLikedMap,
    userCommentedMap,
  };
}

// Enhanced fetch function that includes post interaction data
export async function fetchPostedFeedWithInteractions(
  userId: string,
  currentUserId?: string,
  page: number = 0,
  pageSize: number = 25,
): Promise<EnhancedFragment[]> {
  const supabase = await createClient();
  const offset = page * pageSize;

  // Your own profile also lists your anonymous posts (only you can see
  // they're yours: fragment_authors is readable by the author alone). They
  // never appear on your profile for anyone else.
  let ownerFilter = `user_id.eq.${userId}`;
  if (currentUserId && currentUserId === userId) {
    const anonIds = await myAnonymousPostIds(supabase, userId);
    if (anonIds.length > 0) ownerFilter += `,id.in.(${anonIds.join(",")})`;
  }

  // Fetch the basic posts first
  const { data: posts } = await supabase
    .from("fragments")
    .select()
    .or(ownerFilter)
    .eq("is_draft", false)
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .neq("visibility", "ghost")
    .order("published_at", { ascending: false })
    .range(offset, offset + pageSize - 1);

  if (!posts || posts.length === 0) return [];

  // Get all post IDs
  const postIds = posts.map((post) => post.id);

  // Get interaction data
  const { likeCountMap, commentCountMap, userLikedMap, userCommentedMap } =
    await fetchInteractionData(postIds, currentUserId);

  // Combine all the data
  const enhancedPosts: EnhancedFragment[] = posts.map((post) => ({
    ...post,
    likeCount: likeCountMap[post.id] || 0,
    commentCount: commentCountMap[post.id] || 0,
    userLiked: userLikedMap[post.id] || false,
    userCommented: userCommentedMap[post.id] || false,
  }));

  return enhancedPosts;
}

// Enhanced version of the liked feed function
export async function fetchLikedFeedWithInteractions(
  userId: string,
  currentUserId?: string,
  page: number = 0,
  pageSize: number = 25,
): Promise<EnhancedFragment[]> {
  const supabase = await createClient();
  const offset = page * pageSize;

  // Get the posts the user has liked with pagination
  const { data: reactions } = await supabase
    .from("fragment_reactions")
    .select("fragment_id")
    .eq("user_id", userId)
    .eq("type", LIKE_REACTION_TYPE_ID)
    .range(offset, offset + pageSize - 1);

  if (!reactions || reactions.length === 0) return [];
  const fragmentIds = reactions.map((reaction) => reaction.fragment_id);

  // Fetch the basic posts
  const { data: fragments } = await supabase
    .from("fragments")
    .select()
    .in("id", fragmentIds)
    .order("published_at", { ascending: false });

  if (!fragments || fragments.length === 0) return [];

  // Get interaction data (reuse existing method)
  const { likeCountMap, commentCountMap, userLikedMap, userCommentedMap } =
    await fetchInteractionData(fragmentIds, currentUserId);

  // Combine all the data
  const enhancedPosts: EnhancedFragment[] = fragments.map((post) => ({
    ...post,
    likeCount: likeCountMap[post.id] || 0,
    commentCount: commentCountMap[post.id] || 0,
    userLiked: userLikedMap[post.id] || false,
    userCommented: userCommentedMap[post.id] || false,
  }));

  return enhancedPosts;
}

export async function fetchSavedFeedWithInteractions(
  userId: string,
  currentUserId?: string,
  page: number = 0,
  pageSize: number = 25,
): Promise<EnhancedFragment[]> {
  const supabase = await createClient();
  const offset = page * pageSize;

  // Get the posts the user has saved with pagination
  const { data: saved } = await supabase
    .from("saved_fragments")
    .select("fragment_id")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .range(offset, offset + pageSize - 1);

  if (!saved || saved.length === 0) return [];
  const fragmentIds = saved.map((s) => s.fragment_id);

  // Fetch the basic posts
  const { data: fragments } = await supabase
    .from("fragments")
    .select()
    .in("id", fragmentIds);

  if (!fragments || fragments.length === 0) return [];

  // Get interaction data
  const { likeCountMap, commentCountMap, userLikedMap, userCommentedMap } =
    await fetchInteractionData(fragmentIds, currentUserId);

  // Combine all the data
  const enhancedPosts: EnhancedFragment[] = fragments.map((post) => ({
    ...post,
    likeCount: likeCountMap[post.id] || 0,
    commentCount: commentCountMap[post.id] || 0,
    userLiked: userLikedMap[post.id] || false,
    userCommented: userCommentedMap[post.id] || false,
  }));

  return enhancedPosts;
}

export async function fetchFollowStats(userId: string) {
  const myFollowers = (await fetchFollowers(userId))?.length || 0;
  const myFollowing = (await fetchFollowing(userId))?.length || 0;

  return {
    followersCount: myFollowers,
    followingCount: myFollowing,
  };
}

export async function fetchFollowers(userId: string): Promise<Profile[]> {
  const supabase = await createClient();

  const { data: follows } = await supabase
    .from("follows")
    .select("follower_id")
    .eq("following_id", userId);

  if (!follows || follows.length === 0) {
    return [];
  }

  const followerIds = follows.map((follow) => follow.follower_id);

  const { data: followers } = await supabase
    .from("profiles")
    .select("*")
    .in("id", followerIds);

  return followers || [];
}

export async function fetchFollowing(userId: string): Promise<Profile[]> {
  const supabase = await createClient();

  const { data: follows } = await supabase
    .from("follows")
    .select("following_id")
    .eq("follower_id", userId);

  if (!follows || follows.length === 0) {
    return [];
  }

  const followingIds = follows.map((follow) => follow.following_id);

  const { data: following } = await supabase
    .from("profiles")
    .select("*")
    .in("id", followingIds);

  return following || [];
}

export async function fetchUserProfilesByIds(
  userIds: string[],
): Promise<Record<string, Profile>> {
  if (!userIds || userIds.length === 0) return {};

  const supabase = await createClient();
  const uniqueUserIds = [...new Set(userIds)];

  const fetchedProfiles: Record<string, Profile> = {};

  const { data, error } = await supabase
    .from("profiles")
    .select()
    .in("id", uniqueUserIds);

  if (error || !data) {
    console.error("Error fetching user profiles:", error);
    return {};
  }

  data.forEach((profile) => {
    fetchedProfiles[profile.id] = profile;
  });

  return fetchedProfiles;
}

export async function fetchPostById(postId: string) {
  const supabase = await createClient();

  const { data: post, error } = await supabase
    .from("fragments")
    .select(
      `
      *,
      users:user_id (
        id,
        username,
        avatar_url
      ),
      communities:community_id (
        id,
        name
      )
    `,
    )
    .eq("id", postId)
    .single();

  if (error) {
    console.error("Error fetching post:", error);
    return null;
  }

  return post;
}

export async function fetchSinglePostWithInteractions(
  postId: string,
  currentUserId?: string,
): Promise<EnhancedFragment | null> {
  const supabase = await createClient();

  // Fetch the basic post data first with related user and group data
  const { data: post, error } = await supabase
    .from("fragments")
    .select(
      `
      *,
      profiles:user_id (
        id,
        username,
        avatar_url
      ),
      communities:community_id (
        id,
        name
      )
    `,
    )
    .eq("id", postId)
    .single();

  if (error || !post) {
    console.error("Error fetching post:", error);
    return null;
  }

  // Use the existing helper to get interaction data for this single post
  const { likeCountMap, commentCountMap, userLikedMap, userCommentedMap } =
    await fetchInteractionData([postId], currentUserId);

  // Combine the data
  const enhancedPost: EnhancedFragment = {
    ...post,
    likeCount: likeCountMap[postId] || 0,
    commentCount: commentCountMap[postId] || 0,
    userLiked: userLikedMap[postId] || false,
    userCommented: userCommentedMap[postId] || false,
  };

  return enhancedPost;
}

export async function fetchDraftFeedWithInteractions(
  userId: string,
  currentUserId?: string,
  page: number = 0,
  pageSize: number = 25,
): Promise<EnhancedFragment[]> {
  const supabase = await createClient();
  const offset = page * pageSize;

  // Fetch the basic drafts first
  const { data: drafts } = await supabase
    .from("fragments")
    .select()
    .eq("user_id", userId)
    .eq("is_draft", true)
    .order("created_at", { ascending: false })
    .range(offset, offset + pageSize - 1);

  if (!drafts || drafts.length === 0) return [];

  // Get all draft IDs
  const draftIds = drafts.map((draft) => draft.id);

  // Get interaction data (for drafts that were previously published)
  const { likeCountMap, commentCountMap, userLikedMap, userCommentedMap } =
    await fetchInteractionData(draftIds, currentUserId);

  // Combine all the data
  const enhancedDrafts: EnhancedFragment[] = drafts.map((draft) => ({
    ...draft,
    likeCount: likeCountMap[draft.id] || 0,
    commentCount: commentCountMap[draft.id] || 0,
    userLiked: userLikedMap[draft.id] || false,
    userCommented: userCommentedMap[draft.id] || false,
  }));

  return enhancedDrafts;
}

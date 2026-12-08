"use client";

import type { ReactionSummary } from "@/lib/reactions";
import { User } from "@supabase/supabase-js";
import type { Database } from "../../../database.types";
import { fetchPostedFeedWithInteractions } from "@/utils/supabase/fetch-supabase";
import { usePagination } from "@/hooks/usePagination";
import Post from "@/components/feed/single-post";
import { IconSquareRoundedPlus } from "@tabler/icons-react";
import Link from "next/link";
import { PostSkeleton } from "@/components/ui/skeleton-loaders";

// Types
type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type Fragment = Database["public"]["Tables"]["fragments"]["Row"] & {
  reactions?: ReactionSummary;
  commentCount?: number;
  userCommented?: boolean;
};

export default function PostedFeed({
  currentUser,
  user,
  initialPostedFeed,
  settings,
  userProfiles,
}: {
  currentUser: User;
  user: Profile;
  initialPostedFeed: Fragment[] | null;
  settings: any;
  userProfiles: Record<string, Profile>;
}) {
  const {
    data: posts,
    loadMore,
    isLoading,
    hasMore,
  } = usePagination({
    initialData: initialPostedFeed || [],
    fetchMoreData: async (page) =>
      await fetchPostedFeedWithInteractions(user.id, currentUser.id, page),
  });

  // Check if current user is the profile owner
  const isViewingOwnProfile = currentUser.id === user.id;

  if (posts.length === 0 && isLoading) {
    return (
      <div className="mt-3 space-y-3">
        <PostSkeleton />
        <PostSkeleton />
        <PostSkeleton />
      </div>
    );
  }

  if (posts.length === 0 && !isLoading) {
    return (
      <div className="p-8 text-center">
        <p className="text-gray-500 mb-4">
          {user.username} hasn't posted anything yet.
        </p>

        {isViewingOwnProfile && (
          <Link
            href={"/post/new"}
            className={`my-6 px-4 py-2 inline-flex gap-2 justify-center items-center rounded-full hover:bg-dark dark:hover:bg-light border border-dark dark:border-light hover:text-light dark:hover:text-dark transition-all duration-300 ease-in-out`}
          >
            <IconSquareRoundedPlus size={24} />
            Create your first fragment!
          </Link>
        )}
      </div>
    );
  }

  return (
    <section
      className={`mt-3 pb-[70px] space-y-3 transition-all duration-300 ease-in-out`}
    >
      {posts.map((post) => {
        const postUser = userProfiles[post.user_id || ""];

        if (!postUser) return null;

        return (
          <article
            key={`feed-post-${post.id}`}
            className={`transition-all duration-300 ease-in-out`}
          >
            <Post
              postId={post.id}
              avatar_url={postUser?.avatar_url || ""}
              username={postUser?.username || ""}
              displayName={(postUser as { display_name?: string | null } | undefined)?.display_name ?? null}
              title={post.title || ""}
              content={post.content || ""}
              nsfw={post.is_nsfw || false}
              commentsAllowed={post.comments_open ?? true}
              reactionsAllowed={post.reactions_open ?? true}
              // Never blur your own posts when viewing your profile
              blur={!isViewingOwnProfile && settings?.blur_sensitive_content}
              timestamp={post.published_at || post.created_at!}
              authorId={post.user_id || ""}

              contentWarning={(post as { content_warning?: string | null }).content_warning ?? null}
              // Pass pre-fetched data to avoid loading delay
              initialReactions={post.reactions}
              postType={(post as { post_type?: string | null }).post_type ?? null}
              initialCommentCount={post.commentCount || 0}
              initialUserCommented={post.userCommented || false}
            />
          </article>
        );
      })}

      {!isLoading && posts.length > 0 && (
        <div className="py-4 text-center">
          {hasMore ? (
            <button
              onClick={loadMore}
              disabled={isLoading}
              className={`px-4 py-2 text-sm bg-gray-100 dark:bg-gray-800 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors`}
            >
              {isLoading ? "Loading..." : "Load More Posts"}
            </button>
          ) : (
            <p className="text-gray-500 text-sm">No more posts to show</p>
          )}
        </div>
      )}
    </section>
  );
}

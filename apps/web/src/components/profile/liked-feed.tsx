"use client";

import type { ReactionSummary } from "@ostracon/shared/reactions";
import { useState, useEffect } from "react";
import { User } from "@supabase/supabase-js";
import type { Database } from "../../../database.types";
import { fetchLikedFeedWithInteractions } from "@/utils/supabase/fetch-supabase";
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

export default function LikedFeed({
  currentUser,
  user,
  initialLikedFeed,
  settings,
  userProfiles,
}: {
  currentUser: User;
  user: Profile;
  initialLikedFeed: Fragment[] | null;
  settings: any;
  userProfiles: Record<string, Profile>;
}) {
  const {
    data: posts,
    loadMore,
    isLoading,
    hasMore,
  } = usePagination({
    initialData: initialLikedFeed || [],
    fetchMoreData: async (page) =>
      await fetchLikedFeedWithInteractions(user.id, currentUser.id, page),
  });

  // Check if current user is viewing their own profile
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
        <p className="text-pencil mb-4">
          {user.username} hasn't reacted to any posts yet.
        </p>

        {isViewingOwnProfile && (
          <Link
            href={"/explore"}
            className={`press my-6 h-11 px-5 inline-flex gap-2 justify-center items-center rounded-pill border border-rule-strong text-ink text-ui-lg hover:bg-sand`}
          >
            <IconSquareRoundedPlus size={24} stroke={1.5} aria-hidden="true" />
            Find some posts to react to
          </Link>
        )}
      </div>
    );
  }

  return (
    <section
      className={`mt-3 pb-[70px] space-y-3`}
    >
      {posts.map((post) => {
        const postUser = userProfiles[post.user_id || ""];

        if (!postUser) return null;

        return (
          <article
            key={`liked-post-${post.id}`}
            className={`border-b last-of-type:border-b-0 border-rule`}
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
              blur={!isViewingOwnProfile && settings?.blur_sensitive_content}
              timestamp={post.published_at || post.created_at!}
              authorId={post.user_id || ""}

              contentWarning={(post as { content_warning?: string | null }).content_warning ?? null}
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
              className={`press h-11 px-5 text-ui bg-sand text-ink rounded-pill hover:bg-ink/10`}
            >
              {isLoading ? "Loading..." : "Load more"}
            </button>
          ) : (
            <p className="text-pencil text-ui">No more posts to show</p>
          )}
        </div>
      )}
    </section>
  );
}

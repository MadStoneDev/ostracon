"use client";

import type { ReactionSummary } from "@ostracon/shared/reactions";
import { User } from "@supabase/supabase-js";
import type { Database } from "../../../database.types";
import { fetchPostedFeedWithInteractions } from "@/utils/supabase/fetch-supabase";
import { usePagination } from "@/hooks/usePagination";
import Post from "@/components/feed/single-post";
import { IconSquareRoundedPlus } from "@tabler/icons-react";
import Link from "next/link";
import { PostSkeleton } from "@/components/ui/skeleton-loaders";
import { IconPinFilled } from "@tabler/icons-react";
import { PIN_COPY } from "@ostracon/shared/plus-perks";
import { profileColour, type ProfileColourId } from "@ostracon/shared/profile-colours";
import { accentText } from "@/lib/accent-text";
import { postsEmpty } from "@ostracon/shared/profile-copy";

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
  pinned = [],
  colour = null,
  settings,
  userProfiles,
}: {
  currentUser: User;
  user: Profile;
  initialPostedFeed: Fragment[] | null;
  /** Pinned posts (Ostracon+): first, labelled, and left out of the list below. */
  pinned?: Fragment[];
  colour?: ProfileColourId | null;
  settings: any;
  userProfiles: Record<string, Profile>;
}) {
  const {
    data: loaded,
    loadMore,
    isLoading,
    hasMore,
  } = usePagination({
    initialData: initialPostedFeed || [],
    fetchMoreData: async (page) =>
      await fetchPostedFeedWithInteractions(user.id, currentUser.id, page),
  });

  const pinnedIds = new Set(pinned.map((p) => p.id));
  const posts = [...pinned, ...loaded.filter((p) => !pinnedIds.has(p.id))];
  const accent = accentText(profileColour(colour));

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
        <p className="text-pencil mb-4">
          {postsEmpty(isViewingOwnProfile, user.username ?? "").title}
        </p>

        {isViewingOwnProfile && (
          <Link
            href={"/post/new"}
            className={`press my-6 h-11 px-5 inline-flex gap-2 justify-center items-center rounded-pill border border-rule-strong text-ink text-ui-lg hover:bg-sand`}
          >
            <IconSquareRoundedPlus size={24} stroke={1.5} aria-hidden="true" />
            {postsEmpty(true, user.username ?? "").action}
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
            key={`feed-post-${post.id}`}
          >
            {pinnedIds.has(post.id) && (
              <p className={`mb-1.5 flex items-center gap-1.5 px-1 text-ui-xs font-semibold ${accent.className}`} style={accent.style}>
                <IconPinFilled size={14} aria-hidden="true" />
                {PIN_COPY.label}
              </p>
            )}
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
              isSensitive={!!(post as { is_sensitive?: boolean | null }).is_sensitive}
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

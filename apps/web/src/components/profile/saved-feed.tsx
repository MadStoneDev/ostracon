"use client";

import type { ReactionSummary } from "@ostracon/shared/reactions";
import { User } from "@supabase/supabase-js";
import type { Database } from "../../../database.types";
import Post from "@/components/feed/single-post";
import { IconBookmark } from "@tabler/icons-react";

type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type Fragment = Database["public"]["Tables"]["fragments"]["Row"] & {
  reactions?: ReactionSummary;
  commentCount?: number;
  userCommented?: boolean;
};

export default function SavedFeed({
  currentUser,
  initialSavedFeed,
  userProfiles,
}: {
  currentUser: User;
  initialSavedFeed: Fragment[] | null;
  userProfiles: Record<string, Profile>;
}) {
  const posts = initialSavedFeed || [];

  if (posts.length === 0) {
    return (
      <div className="p-8 text-center">
        <IconBookmark size={48} stroke={1.5} className="mx-auto mb-4 text-pencil" aria-hidden="true" />
        <p className="text-pencil">No saved posts yet.</p>
        <p className="text-pencil text-ui mt-2">
          Bookmark posts to find them here later.
        </p>
      </div>
    );
  }

  return (
    <section
      className="mt-3 pb-[70px] space-y-3"
    >
      {posts.map((post) => {
        const postUser = userProfiles[post.user_id || ""];

        if (!postUser) return null;

        return (
          <article
            key={`saved-post-${post.id}`}
          >
            <Post
              postId={post.id}
              avatar_url={postUser?.avatar_url || ""}
              username={postUser?.username || ""}
              title={post.title || ""}
              content={post.content || ""}
              nsfw={post.is_nsfw || false}
              commentsAllowed={post.comments_open ?? true}
              reactionsAllowed={post.reactions_open ?? true}
              timestamp={post.published_at || post.created_at!}
              authorId={post.user_id || ""}

              contentWarning={(post as { content_warning?: string | null }).content_warning ?? null}
              initialReactions={post.reactions}
              isSensitive={!!(post as { is_sensitive?: boolean | null }).is_sensitive}
              initialCommentCount={post.commentCount || 0}
              initialUserCommented={post.userCommented || false}
            />
          </article>
        );
      })}
    </section>
  );
}

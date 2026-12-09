"use client";

import type { ReactionSummary } from "@ostracon/shared/reactions";
import { User } from "@supabase/supabase-js";
import type { Database } from "../../../database.types";
import { fetchDraftFeedWithInteractions } from "@/utils/supabase/fetch-supabase";
import { usePagination } from "@/hooks/usePagination";
import { IconSquareRoundedPlus } from "@tabler/icons-react";
import Link from "next/link";
import Post from "@/components/feed/single-post";
import { PostSkeleton } from "@/components/ui/skeleton-loaders";

// Types
type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type Fragment = Database["public"]["Tables"]["fragments"]["Row"] & {
  reactions?: ReactionSummary;
  commentCount?: number;
  userCommented?: boolean;
};

export default function DraftsFeed({
  currentUser,
  user,
  initialDraftsFeed,
}: {
  currentUser: User;
  user: Profile;
  initialDraftsFeed: Fragment[] | null;
}) {
  const {
    data: drafts,
    loadMore,
    isLoading,
    hasMore,
  } = usePagination({
    initialData: initialDraftsFeed || [],
    fetchMoreData: async (page) =>
      await fetchDraftFeedWithInteractions(user.id, currentUser.id, page),
  });

  if (drafts.length === 0 && isLoading) {
    return (
      <div className="mt-3 space-y-3">
        <PostSkeleton />
        <PostSkeleton />
      </div>
    );
  }

  if (drafts.length === 0 && !isLoading) {
    return (
      <div className="p-8 text-center">
        <p className="text-pencil mb-4">No drafts found.</p>

        <Link
          href={"/post/new"}
          className={`press my-6 h-11 px-5 inline-flex gap-2 justify-center items-center rounded-pill border border-rule-strong text-ink text-ui-lg hover:bg-sand`}
        >
          <IconSquareRoundedPlus size={24} stroke={1.5} aria-hidden="true" />
          Start a new draft!
        </Link>
      </div>
    );
  }

  if (currentUser.id !== user.id) {
    return <div>You can't view other people's drafts</div>;
  }

  return (
    <section className={`mt-3 pb-[70px] space-y-3`}>
      {drafts.map((draft) => {
        return (
          <article
            key={`draft-${draft.id}`}
          >
            <Post
              postId={draft.id}
              avatar_url={user?.avatar_url || ""}
              username={user?.username || ""}
              displayName={(user as { display_name?: string | null } | undefined)?.display_name ?? null}
              title={draft.title || ""}
              content={draft.content || ""}
              nsfw={draft.is_nsfw || false}
              commentsAllowed={draft.comments_open ?? true}
              reactionsAllowed={draft.reactions_open ?? true}
              // Never blur your own posts when viewing your profile
              blur={false}
              timestamp={draft.published_at || draft.created_at!}
              authorId={draft.user_id || ""}

              contentWarning={(draft as { content_warning?: string | null }).content_warning ?? null}
              // Pass pre-fetched data to avoid loading delay
              initialReactions={draft.reactions}
              postType={(draft as { post_type?: string | null }).post_type ?? null}
              initialCommentCount={draft.commentCount || 0}
              initialUserCommented={draft.userCommented || false}
            />
          </article>
        );
      })}

      {!isLoading && drafts.length > 0 && (
        <div className="py-4 text-center">
          {hasMore ? (
            <button
              onClick={loadMore}
              disabled={isLoading}
              className={`press h-11 px-5 text-ui bg-sand text-ink rounded-pill hover:bg-ink/10`}
            >
              {isLoading ? "Loading..." : "Load More Drafts"}
            </button>
          ) : (
            <p className="text-pencil text-ui">No more drafts to show</p>
          )}
        </div>
      )}
    </section>
  );
}

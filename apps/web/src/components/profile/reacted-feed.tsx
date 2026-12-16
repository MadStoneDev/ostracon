"use client";

import { useState } from "react";
import Link from "next/link";
import { IconSquareRoundedPlus } from "@tabler/icons-react";

import Post from "@/components/feed/single-post";
import { loadReactedPage, type ReactedFeedPage } from "@/actions/profile-tab-actions";
import { REACTED_EMPTY, REACTED_EMPTY_OTHER } from "@ostracon/shared/profile-copy";

/**
 * The Reacted tab: posts reacted to, newest reaction first, on anyone's
 * profile unless its owner turned off "Show posts I've reacted to"
 * (migration 024). The first page comes with the profile page; "Load more"
 * fetches the next one by cursor.
 */
export default function ReactedFeed({
  initial,
  blurSensitive,
  userId = null,
  own = true,
}: {
  initial: ReactedFeedPage;
  blurSensitive: boolean;
  /** Someone else's profile: whose list. */
  userId?: string | null;
  own?: boolean;
}) {
  const [posts, setPosts] = useState(initial.posts);
  const [profiles, setProfiles] = useState(initial.userProfiles);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMore = async () => {
    if (!cursor || loading) return;
    setLoading(true);
    setError(null);
    try {
      const page = await loadReactedPage(cursor, 20, userId);
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...page.posts.filter((p) => !seen.has(p.id))];
      });
      setProfiles((prev) => ({ ...prev, ...page.userProfiles }));
      setCursor(page.nextCursor);
    } catch {
      setError("Couldn't load more. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  if (posts.length === 0 && !cursor && !own) {
    return (
      <div className="p-8 text-center">
        <p className="mb-1 text-ui-lg font-medium">{REACTED_EMPTY_OTHER.title}</p>
        <p className="text-ui text-pencil">{REACTED_EMPTY_OTHER.body}</p>
      </div>
    );
  }

  if (posts.length === 0 && !cursor) {
    return (
      <div className="p-8 text-center">
        <p className="mb-1 text-ui-lg font-medium">{REACTED_EMPTY.title}</p>
        <p className="mb-4 text-ui text-pencil">{REACTED_EMPTY.body}</p>
        <Link
          href="/explore"
          className="press my-6 inline-flex h-11 items-center justify-center gap-2 rounded-pill border border-rule-strong px-5 text-ui-lg text-ink hover:bg-sand"
        >
          <IconSquareRoundedPlus size={24} stroke={1.5} aria-hidden="true" />
          {REACTED_EMPTY.action}
        </Link>
      </div>
    );
  }

  return (
    <section className="mt-3 space-y-3 pb-[70px]">
      {posts.map((post) => {
        const author = profiles[post.user_id || ""];
        if (!author) return null;
        return (
          <article key={`reacted-${post.id}`} className="border-b border-rule last-of-type:border-b-0">
            <Post
              postId={post.id}
              avatar_url={author.avatar_url || ""}
              username={author.username || ""}
              displayName={(author as { display_name?: string | null }).display_name ?? null}
              title={post.title || ""}
              content={post.content || ""}
              nsfw={post.is_nsfw || false}
              commentsAllowed={post.comments_open ?? true}
              reactionsAllowed={post.reactions_open ?? true}
              blur={blurSensitive}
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

      <div className="py-4 text-center">
        {error && (
          <p role="alert" className="pb-2 text-ui text-destructive">
            {error}
          </p>
        )}
        {cursor ? (
          <button
            type="button"
            onClick={loadMore}
            disabled={loading}
            className="press h-11 rounded-pill bg-sand px-5 text-ui text-ink hover:bg-ink/10 disabled:opacity-50"
          >
            {loading ? "Loading..." : "Load more"}
          </button>
        ) : (
          <p className="text-ui text-pencil">
            {own ? "That's everything you've reacted to." : "That's everything they've reacted to."}
          </p>
        )}
      </div>
    </section>
  );
}

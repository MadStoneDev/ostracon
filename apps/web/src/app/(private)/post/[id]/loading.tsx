"use client";

import { useParams, usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import Post from "@/components/feed/single-post";
import { PostSkeleton } from "@/components/ui/skeleton-loaders";
import { activeWebAccount, useWebCacheEntry } from "@/lib/view-cache";
import { postKey } from "@ostracon/shared/view-cache";
import type { FeedPost } from "@ostracon/shared/feeds";

const noSubscribe = () => () => {};

/**
 * Opening a post (F.20): while its page loads, the post as the feed had it
 * (src/lib/view-cache.ts, put there on hover or press) is shown straight
 * away, with the comments to follow. Without a copy (a link from
 * elsewhere), the usual skeleton.
 */
export default function PostLoading() {
  const { id } = useParams<{ id: string }>();
  const pathname = usePathname();
  // Only the post page itself (this boundary also covers edit, likes, report).
  const onPostPage = pathname === `/post/${id}`;
  const account = useSyncExternalStore(noSubscribe, activeWebAccount, () => null);
  const cached = useWebCacheEntry<FeedPost>(account, onPostPage && id ? postKey(id) : null)?.data;

  if (!cached) {
    return (
      <div className="mx-auto flex w-full max-w-column flex-col gap-stack" aria-busy="true">
        <PostSkeleton />
        <span className="sr-only">Loading post</span>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-column flex-col gap-stack" aria-busy="true">
      <Post
        postId={cached.id}
        avatar_url={cached.author?.avatarUrl || ""}
        username={cached.author?.username || ""}
        displayName={cached.isAnonymous ? null : (cached.author?.displayName ?? null)}
        title={cached.title || ""}
        content={cached.content}
        nsfw={cached.isNsfw}
        commentsAllowed={cached.commentsOpen}
        reactionsAllowed={cached.reactionsOpen}
        timestamp={cached.publishedAt}
        groupId={cached.community?.id ?? null}
        groupName={cached.community?.name || ""}
        authorId={cached.author?.id || ""}
        contentWarning={cached.contentWarning}
        isSensitive={cached.isSensitive}
        isOwnHint={cached.isOwn}
        initialReactions={cached.reactions}
        initialCommentCount={cached.commentCount}
        initialUserCommented={cached.viewerCommented}
      />
      <p className="py-4 text-center text-ui text-pencil" role="status">
        Loading comments…
      </p>
    </div>
  );
}

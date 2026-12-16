"use client";

import { useState } from "react";
import Post from "@/components/feed/single-post";
import type { FeedPost } from "@ostracon/shared/feeds";

/** What a card shows above the text: the story chapter or thread (as the feed's). */
function kickerFor(post: FeedPost): { label: string; href: string } | null {
  if (post.story) {
    return {
      label: post.story.chapter ? `${post.story.title} · Ch. ${post.story.chapter}` : post.story.title,
      href: `/story/${post.story.id}/${post.id}`,
    };
  }
  if (post.threadTitle) return { label: `Thread · ${post.threadTitle}`, href: `/post/${post.id}` };
  return null;
}

/** A tag page's posts (/tag/:slug), the same cards as the feed. */
export default function TagPosts({ initialPosts, blur }: { initialPosts: FeedPost[]; blur: boolean }) {
  const [posts, setPosts] = useState(initialPosts);
  return (
    <div className="flex flex-col">
      {posts.map((post) => (
        <div key={post.id} className="w-full">
          <Post
            postId={post.id}
            avatar_url={post.author?.avatarUrl || ""}
            username={post.author?.username || ""}
            displayName={post.isAnonymous ? null : (post.author?.displayName ?? null)}
            title={post.title || ""}
            content={post.content}
            nsfw={post.isNsfw}
            commentsAllowed={post.commentsOpen}
            reactionsAllowed={post.reactionsOpen}
            blur={blur}
            timestamp={post.publishedAt}
            groupId={post.community?.id ?? null}
            groupName={post.community?.name || ""}
            authorId={post.author?.id || ""}
            contentWarning={post.contentWarning}
            onDelete={(id) => setPosts((list) => list.filter((p) => p.id !== id))}
            isSensitive={post.isSensitive}
            kicker={kickerFor(post)}
            isOwnHint={post.isOwn}
            initialReactions={post.reactions}
            initialCommentCount={post.commentCount}
            initialUserCommented={post.viewerCommented}
            visibility={post.visibility}
            extras={{
              visibility: post.visibility,
              editedAt: post.editedAt ?? null,
              allowReposts: post.allowReposts !== false,
              viewerReposted: !!post.viewerReposted,
              quote: post.quote ?? null,
            }}
            repostedBy={post.repostedBy ?? null}
          />
        </div>
      ))}
    </div>
  );
}

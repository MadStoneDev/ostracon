"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Post from "@/components/feed/single-post";
import { createClient } from "@/utils/supabase/client";
import { emptyReactionSummary, reactionSetFor } from "@ostracon/shared/reactions";
import { COMMUNITY_TEXT } from "@ostracon/shared/community-rules";
import { loadReactionSummaries } from "@/lib/reaction-summaries";
import type { SupabaseClient } from "@supabase/supabase-js";

const PAGE_SIZE = 25;

type CommunityFeedProps = {
  communityId: string;
};

export default function CommunityFeed({ communityId }: CommunityFeedProps) {
  const supabase = useMemo(() => createClient(), []);

  const [posts, setPosts] = useState<any[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [page, setPage] = useState(0);
  const loadingRef = useRef<HTMLDivElement>(null);

  const handleDeletePost = useCallback((deletedPostId: string) => {
    setPosts((prev) => prev.filter((post) => post.id !== deletedPostId));
  }, []);

  const fetchPosts = useCallback(
    async (pageNum: number, userId: string | null) => {
      const { data: rawPosts, error: postsError } = await supabase
        .from("fragments")
        .select(
          `
          *,
          profiles:user_id (username, display_name, avatar_url),
          communities:community_id (name)
        `,
        )
        .eq("community_id", communityId)
        .eq("is_draft", false)
        .not("published_at", "is", null)
        .lte("published_at", new Date().toISOString())
        .order("published_at", { ascending: false })
        .range(pageNum * PAGE_SIZE, (pageNum + 1) * PAGE_SIZE - 1);

      if (postsError || !rawPosts) return [];

      // Fetch interaction data
      const postIds = rawPosts.map((p) => p.id);

      const [reactionMap, commentsData] = await Promise.all([
        loadReactionSummaries(supabase as unknown as SupabaseClient, postIds),
        supabase
          .from("fragment_comments")
          .select("fragment_id, user_id")
          .in("fragment_id", postIds),
      ]);


      const commentCountMap: Record<string, number> = {};
      const userCommentedMap: Record<string, boolean> = {};
      for (const comment of commentsData.data || []) {
        if (comment.fragment_id) {
          commentCountMap[comment.fragment_id] =
            (commentCountMap[comment.fragment_id] || 0) + 1;
          if (userId === comment.user_id)
            userCommentedMap[comment.fragment_id] = true;
        }
      }

      return rawPosts.map((post) => ({
        ...post,
        reactions:
          reactionMap[post.id] ??
          emptyReactionSummary(
            reactionSetFor({
              postType: (post as { post_type?: string | null }).post_type,
              isNsfw: post.is_nsfw,
            }),
          ),
        commentCount: commentCountMap[post.id] || 0,
        userCommented: userCommentedMap[post.id] || false,
      }));
    },
    [communityId, supabase],
  );

  useEffect(() => {
    const init = async () => {
      setIsLoading(true);
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const userId = user?.id || null;
      setCurrentUserId(userId);

      const initialPosts = await fetchPosts(0, userId);
      setPosts(initialPosts);
      setHasMore(initialPosts.length === PAGE_SIZE);
      setIsLoading(false);
    };
    init();
  }, [fetchPosts, supabase]);

  const loadMore = useCallback(async () => {
    if (!hasMore || isLoadingMore) return;
    setIsLoadingMore(true);
    const nextPage = page + 1;
    const morePosts = await fetchPosts(nextPage, currentUserId);
    setPosts((prev) => [...prev, ...morePosts]);
    setPage(nextPage);
    setHasMore(morePosts.length === PAGE_SIZE);
    setIsLoadingMore(false);
  }, [page, hasMore, isLoadingMore, currentUserId, fetchPosts]);

  useEffect(() => {
    if (!loadingRef.current || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !isLoadingMore && hasMore) {
          loadMore();
        }
      },
      { threshold: 0.1 },
    );
    observer.observe(loadingRef.current);
    return () => observer.disconnect();
  }, [isLoadingMore, hasMore, loadMore]);

  if (isLoading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="w-full py-4 animate-pulse motion-reduce:animate-none"
          >
            <div className="flex items-center space-x-3">
              <div className="rounded-full bg-sand h-10 w-10" />
              <div className="flex-1 space-y-2">
                <div className="h-4 bg-sand rounded w-1/4" />
                <div className="h-3 bg-sand rounded w-1/5" />
              </div>
            </div>
            <div className="space-y-2 mt-4">
              <div className="h-4 bg-sand rounded w-3/4" />
              <div className="h-4 bg-sand rounded w-full" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (posts.length === 0) {
    return (
      <div className="flex flex-col items-center gap-1 py-8 text-center">
        <p className="text-ui-lg font-medium">{COMMUNITY_TEXT.noPostsTitle}</p>
        <p className="text-ui text-pencil">{COMMUNITY_TEXT.noPostsBody}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col space-y-3">
      {posts.map((post) => (
        <article key={`community-post-${post.id}`} className="w-full">
          <Post
            postId={post.id}
            avatar_url={post.profiles?.avatar_url || ""}
            username={post.profiles?.username || ""}
            displayName={post.profiles?.display_name ?? null}
            title={post.title || ""}
            content={post.content || ""}
            nsfw={post.is_nsfw || false}
            commentsAllowed={post.comments_open ?? true}
            reactionsAllowed={post.reactions_open ?? true}
            timestamp={post.published_at || ""}
            groupId={post.community_id}
            groupName={post.communities?.name || ""}
            authorId={post.user_id || ""}

            contentWarning={(post as { content_warning?: string | null }).content_warning ?? null}
            onDelete={handleDeletePost}
            initialReactions={post.reactions}
            initialCommentCount={post.commentCount}
            initialUserCommented={post.userCommented}
          />
        </article>
      ))}

      <div ref={loadingRef} className="py-4 text-center">
        {isLoadingMore ? (
          <div className="flex justify-center items-center space-x-2">
            <div className="w-4 h-4 rounded-full bg-coral animate-pulse motion-reduce:animate-none" />
            <div className="w-4 h-4 rounded-full bg-coral animate-pulse motion-reduce:animate-none delay-150" />
            <div className="w-4 h-4 rounded-full bg-coral animate-pulse motion-reduce:animate-none delay-300" />
          </div>
        ) : hasMore ? (
          <button
            onClick={loadMore}
            className="press min-h-tap px-5 text-ui font-medium text-ink bg-sand rounded-pill hover:bg-rule"
          >
            Load more posts
          </button>
        ) : posts.length > PAGE_SIZE ? (
          <p className="text-pencil text-ui">No more posts to show</p>
        ) : null}
      </div>
    </div>
  );
}

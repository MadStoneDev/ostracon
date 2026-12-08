"use client";

import { useRouter } from "next/navigation";
import React, {
  useState,
  useEffect,
  useOptimistic,
  useTransition,
  useCallback,
} from "react";

import { createClient } from "@/utils/supabase/client";
import { setFragmentReaction, deleteFragment } from "@/actions/fragment-actions";
import { saveFragment, unsaveFragment } from "@/actions/save-actions";
import { createRepost, deleteRepost } from "@/actions/repost-actions";

import SinglePostReply from "@/components/ui/single-post-reply";
import { PostHeader } from "@/components/feed/post/post-header";
import { PostTags } from "@/components/feed/post/post-tags";
import { PostContent } from "@/components/feed/post/post-content";
import { PostActions } from "@/components/feed/post/post-actions";
import { ContentWarningGate } from "@/components/feed/post/content-warning-gate";
import { useReaderPrefs } from "@/hooks/use-reader-prefs";
import { isAnonymousAuthor } from "@/lib/anonymous";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import {
  applyViewerReaction,
  reactionAfterTap,
  type ReactionSummary,
} from "@/lib/reactions";
import {
  loadReactionSummaries,
  placeholderReactionSummary,
} from "@/lib/reaction-summaries";

type PostState = {
  reactions: ReactionSummary;
  hasCommented: boolean;
  commentCount: number;
};

type PostProps = {
  postId: string;
  avatar_url: string;
  username: string;
  title?: string;
  content: string;
  nsfw: boolean;
  commentsAllowed?: boolean;
  reactionsAllowed?: boolean;
  blur?: boolean;
  groupId?: string | null;
  groupName?: string;
  timestamp: string;
  truncate?: boolean;
  isExpanded?: boolean;
  referenceOnly?: boolean;
  authorId?: string;
  /** Optional content warning: the post stays collapsed until opened. */
  contentWarning?: string | null;
  onDelete?: (postId: string) => void;
  /** vent / thread / story: picks the reaction set until reactions load. */
  postType?: string | null;
  // Pre-fetched data props
  /** The post's reactions (loaded here if not given). */
  initialReactions?: ReactionSummary;
  initialCommentCount?: number;
  initialUserCommented?: boolean;
};

export default function Post({
  postId,
  avatar_url,
  username,
  title,
  content,
  nsfw,
  commentsAllowed = true,
  reactionsAllowed = true,
  groupId = null,
  groupName = "",
  blur = true,
  timestamp,
  truncate = true,
  isExpanded = false,
  referenceOnly = false,
  authorId = "",
  contentWarning = null,
  onDelete,
  postType = null,
  initialReactions,
  initialCommentCount,
  initialUserCommented,
}: PostProps) {
  // Hooks
  const router = useRouter();
  const supabase = createClient();

  // State management
  const [isCurrentUserPost, setIsCurrentUserPost] = useState(false);
  const [blurred, setBlurred] = useState(nsfw && blur);
  const [showOptions, setShowOptions] = useState(false);
  const [startReply, setStartReply] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleted, setIsDeleted] = useState(false);
  const [isDataLoading, setIsDataLoading] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [hasReposted, setHasReposted] = useState(false);
  const [repostCount, setRepostCount] = useState(0);
  const anonymous = isAnonymousAuthor(authorId);
  const readerPrefs = useReaderPrefs();
  const [cwOpen, setCwOpen] = useState(false);

  // Initialize state with pre-fetched data
  const [baseState, setBaseState] = useState<PostState>({
    reactions: initialReactions ?? placeholderReactionSummary({ postType, isNsfw: nsfw }),
    hasCommented: initialUserCommented ?? false,
    commentCount: initialCommentCount ?? 0,
  });

  const [isPending, startTransition] = useTransition();

  const [optimisticState, updateOptimisticState] = useOptimistic<
    PostState,
    Partial<PostState>
  >(baseState, (state, update) => ({ ...state, ...update }));

  const handleDeletePost = async () => {
    setIsDeleting(true);
    setDeleteError(null);

    try {
      setIsDeleted(true);

      if (onDelete) {
        onDelete(postId);
      }

      const result = await deleteFragment(postId);

      if (!result.success) {
        throw new Error(result.error || "Failed to delete post");
      }

      if (isExpanded) {
        router.push("/explore");
        router.refresh();
      }
    } catch (error) {
      // Revert the optimistic deletion
      setIsDeleted(false);
      setDeleteError(
        typeof error === "object" && error !== null && "message" in error
          ? String(error.message)
          : "Failed to delete post.",
      );
    } finally {
      setIsDeleting(false);
    }
  };

  // Check if this post belongs to the current user - Run once on mount
  useEffect(() => {
    const checkIfCurrentUserPost = async () => {
      const { data: userData } = await supabase.auth.getUser();
      setCurrentUser(userData.user ?? null);

      if (!userData?.user) return;

      if (anonymous) {
        // Anonymous: only the author can read their fragment_authors row.
        const { data: mine } = await supabase
          .from("fragment_authors")
          .select("fragment_id")
          .eq("fragment_id", postId)
          .maybeSingle();
        setIsCurrentUserPost(!!mine);
      } else if (authorId) {
        setIsCurrentUserPost(userData.user.id === authorId);
      } else {
        const { data: userProfile } = await supabase
          .from("profiles")
          .select("username")
          .eq("id", userData.user.id)
          .single();

        setIsCurrentUserPost(userProfile?.username === username);
      }

      // Check saved status
      const { data: savedData } = await supabase
        .from("saved_fragments")
        .select("fragment_id")
        .eq("user_id", userData.user.id)
        .eq("fragment_id", postId)
        .maybeSingle();

      setIsSaved(!!savedData);
    };

    checkIfCurrentUserPost();
  }, [supabase, username, authorId, postId, anonymous]);

  // Only fetch what wasn't provided through props
  useEffect(() => {
    const needReactions = initialReactions === undefined;
    const needComments =
      initialCommentCount === undefined || initialUserCommented === undefined;
    if (!needReactions && !needComments) return;

    let cancelled = false;
    const fetchPostData = async () => {
      setIsDataLoading(true);
      try {
        const { data: userData } = await supabase.auth.getUser();
        const userId = userData?.user?.id;

        const [summaries, commentsResult, userCommentedResult] = await Promise.all([
          needReactions
            ? loadReactionSummaries(supabase as unknown as SupabaseClient, [postId])
            : Promise.resolve(null),
          needComments
            ? supabase
                .from("fragment_comments")
                .select("*", { count: "exact", head: true })
                .eq("fragment_id", postId)
            : Promise.resolve(null),
          needComments && userId
            ? supabase
                .from("fragment_comments")
                .select("id")
                .eq("fragment_id", postId)
                .eq("user_id", userId)
                .limit(1)
                .maybeSingle()
            : Promise.resolve(null),
        ]);
        if (cancelled) return;

        const stateUpdate: Partial<PostState> = {};
        if (summaries?.[postId]) stateUpdate.reactions = summaries[postId];
        if (commentsResult) {
          stateUpdate.commentCount = commentsResult.error ? 0 : commentsResult.count || 0;
        }
        if (userCommentedResult) {
          stateUpdate.hasCommented = !userCommentedResult.error && !!userCommentedResult.data;
        }
        if (Object.keys(stateUpdate).length > 0) {
          setBaseState((prev) => ({ ...prev, ...stateUpdate }));
        }
      } catch {
        // Error handled silently
      } finally {
        if (!cancelled) setIsDataLoading(false);
      }
    };

    fetchPostData();
    return () => {
      cancelled = true;
    };
  }, [postId, supabase, initialReactions, initialCommentCount, initialUserCommented]);

  // Update blurred state when nsfw or blur props change
  useEffect(() => {
    setBlurred(nsfw && blur);
  }, [nsfw, blur]);

  // Ensure start reply is false if comments are not allowed
  useEffect(() => {
    if (!commentsAllowed && startReply) {
      setStartReply(false);
    }
  }, [commentsAllowed, startReply]);

  // Tap a reaction: set it, switch to it, or remove it if it's yours.
  const handleReact = useCallback(
    async (key: string) => {
      if (isPending) return;
      const previous = baseState.reactions;
      const next = reactionAfterTap(previous.viewerReaction, key);
      // Reactions off: only removing your own still works.
      if (!reactionsAllowed && next !== null) return;

      const { data: userData } = await supabase.auth.getUser();
      if (!userData?.user) {
        router.push("/login");
        return;
      }

      const optimistic = applyViewerReaction(previous, next);
      startTransition(() => {
        updateOptimisticState({ reactions: optimistic });
      });
      setBaseState((prev) => ({ ...prev, reactions: optimistic }));

      try {
        const result = await setFragmentReaction(postId, next);
        if (!result.success || !result.data) {
          throw new Error(result.error || "Failed to update reaction");
        }
        const confirmed = result.data.reactions;
        setBaseState((prev) => ({ ...prev, reactions: confirmed }));
      } catch {
        setBaseState((prev) => ({ ...prev, reactions: previous }));
        startTransition(() => {
          updateOptimisticState({ reactions: previous });
        });
      }
    },
    [
      reactionsAllowed,
      isPending,
      supabase,
      router,
      baseState.reactions,
      postId,
      updateOptimisticState,
    ],
  );

  const handleToggleSave = useCallback(async () => {
    const previousSaved = isSaved;
    setIsSaved(!isSaved);

    try {
      const result = previousSaved
        ? await unsaveFragment(postId)
        : await saveFragment(postId);

      if (!result.success) {
        setIsSaved(previousSaved);
      }
    } catch {
      setIsSaved(previousSaved);
    }
  }, [isSaved, postId]);

  const handleRepost = useCallback(async () => {
    if (!currentUser || authorId === currentUser.id || isCurrentUserPost) return;

    const wasReposted = hasReposted;
    setHasReposted(!hasReposted);
    setRepostCount((c) => (wasReposted ? c - 1 : c + 1));

    try {
      const result = wasReposted
        ? await deleteRepost(postId)
        : await createRepost(postId);

      if (!result.success) {
        setHasReposted(wasReposted);
        setRepostCount((c) => (wasReposted ? c + 1 : c - 1));
      }
    } catch {
      setHasReposted(wasReposted);
      setRepostCount((c) => (wasReposted ? c + 1 : c - 1));
    }
  }, [hasReposted, postId, currentUser, authorId, isCurrentUserPost]);

  const handleCommentAdded = useCallback(() => {
    if (isPending) return;

    startTransition(() => {
      updateOptimisticState({
        hasCommented: true,
        commentCount: optimisticState.commentCount + 1,
      });
    });

    setBaseState((prev) => ({
      ...prev,
      hasCommented: true,
      commentCount: prev.commentCount + 1,
    }));
  }, [isPending, updateOptimisticState, optimisticState.commentCount]);

  // If this post has been deleted, don't render it
  if (isDeleted) {
    return null;
  }

  return (
    <div className="p-4 relative bg-neutral-200/70 dark:bg-neutral-50/10 rounded-lg transition-all duration-300 ease-in-out">
      {/* Delete Confirmation Overlay */}
      {showDeleteConfirm && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-neutral-50/90 dark:bg-neutral-800/90 rounded-md">
          <div className="p-6 max-w-sm">
            <h3 className="text-lg font-bold mb-2 text-dark dark:text-light">
              Delete Post
            </h3>
            <p className="mb-6 text-dark dark:text-light">
              Are you sure you want to delete this post? This action cannot be
              undone.
            </p>

            {deleteError && (
              <div className="mb-4 p-2 text-sm bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-300 rounded">
                {deleteError}
              </div>
            )}

            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="px-4 py-2 rounded-md border border-gray-300 dark:border-gray-600 text-dark dark:text-light hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                disabled={isDeleting}
              >
                Cancel
              </button>
              <button
                onClick={handleDeletePost}
                className="px-4 py-2 bg-red-500 hover:bg-red-600 text-white rounded-md transition-colors disabled:opacity-50"
                disabled={isDeleting}
              >
                {isDeleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      <PostHeader
        authorId={authorId}
        currentUser={currentUser}
        avatar_url={avatar_url}
        username={username}
        timestamp={timestamp}
        isCurrentUserPost={isCurrentUserPost}
        showOptions={showOptions}
        setShowOptions={setShowOptions}
        postId={postId}
        referenceOnly={referenceOnly}
        setShowDeleteConfirm={setShowDeleteConfirm}
        anonymous={anonymous}
      />

      {contentWarning &&
      !cwOpen &&
      !isCurrentUserPost &&
      !(readerPrefs.loaded && readerPrefs.expandContentWarnings) ? (
        <ContentWarningGate warning={contentWarning} onOpen={() => setCwOpen(true)} />
      ) : (
        <>
          {contentWarning && (
            <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
              Content warning: {contentWarning}
            </p>
          )}

          <PostTags
            nsfw={nsfw}
            blurred={blurred}
            setBlurred={setBlurred}
            groupId={groupId}
            groupName={groupName}
          />

          <PostContent
            nsfw={nsfw}
            blurred={blurred}
            isExpanded={isExpanded}
            router={router}
            postId={postId}
            title={title}
            content={content}
            truncate={truncate}
          />
        </>
      )}

      {!referenceOnly && (
        <>
          <PostActions
            blurred={blurred}
            reactionsAllowed={reactionsAllowed}
            optimisticState={optimisticState}
            isPending={isPending}
            handleReact={handleReact}
            commentsAllowed={commentsAllowed}
            setStartReply={setStartReply}
            startReply={startReply}
            postId={postId}
            isLoading={isDataLoading}
            isSaved={isSaved}
            onToggleSave={currentUser ? handleToggleSave : undefined}
            repostCount={repostCount}
            userReposted={hasReposted}
            onRepost={
              currentUser && authorId !== currentUser.id && !isCurrentUserPost
                ? handleRepost
                : undefined
            }
          />

          {commentsAllowed && (
            <SinglePostReply
              startReply={startReply}
              setStartReply={setStartReply}
              avatarUrl={avatar_url}
              username={username}
              postId={postId}
              content={content}
              truncate={truncate}
              isExpanded={isExpanded}
              onCommentAdded={handleCommentAdded}
            />
          )}
        </>
      )}
    </div>
  );
}

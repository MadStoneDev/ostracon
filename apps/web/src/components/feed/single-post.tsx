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

import Link from "next/link";
import { PostAuthor } from "@/components/feed/post/post-author";
import { PostMenu } from "@/components/feed/post/post-menu";
import { PostContent } from "@/components/feed/post/post-content";
import { PostActions } from "@/components/feed/post/post-actions";
import { ContentWarningGate } from "@/components/feed/post/content-warning-gate";
import { RepostLine } from "@/components/feed/post/repost-line";
import { QuoteCard } from "@/components/feed/post/quote-card";
import {
  DELETE_POST_CONFIRM,
  REACTION_FAILED_NOTE,
  REACTIONS_OFF_NOTE,
  canRepost,
  savedToast,
} from "@ostracon/shared/post-rules";
import { REACTIONS_TAB } from "@ostracon/shared/post-people";
import { toast } from "@/hooks/use-toast";
import { extrasFromRow, type PostExtras, type PostExtrasRow } from "@ostracon/shared/post-extras";
import type { FeedReposter } from "@ostracon/shared/feeds";
import { Card } from "@/components/ui/card";
import { CwChip, NsfwChip } from "@/components/ui/chip";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { removeCommunityPostAction } from "@/actions/community-moderation-actions";
import { COMMUNITY_MOD_TEXT } from "@ostracon/shared/community-admin";
import { cn } from "@/lib/utils";
import { useReaderPrefs } from "@/hooks/use-reader-prefs";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";
import { personName } from "@ostracon/shared/display-name";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import {
  applyViewerReaction,
  reactionAfterTap,
  type ReactionSummary,
} from "@ostracon/shared/reactions";
import {
  loadReactionRows,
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
  /** Optional display name ("Name · @handle"); ignored on anonymous posts. */
  displayName?: string | null;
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
  /**
   * Marked sensitive (F.32): "· Sensitive" in the meta line, Support and
   * Relate reactions only, no repost button. Left out: read with the
   * reactions when the card loads them, else not sensitive.
   */
  isSensitive?: boolean;
  /** Above the text: "The Lighthouse Keeper · Ch. 4" (a chapter), a thread's name. */
  kicker?: { label: string; href: string } | null;
  /** The feed already knows the viewer wrote it (anonymous posts too). */
  isOwnHint?: boolean;
  // Pre-fetched data props
  /** The post's reactions (loaded here if not given). */
  initialReactions?: ReactionSummary;
  /** After a reaction is saved (the feed keeps its cached copy in step, F.20). */
  onReactionsChange?: (reactions: ReactionSummary) => void;
  initialCommentCount?: number;
  initialUserCommented?: boolean;
  /** public, followers, mutuals, ghost: a lock in the meta line when not public. */
  visibility?: string | null;
  /**
   * Edited, reposts and a quote post's original (F.23). Left out: the card
   * loads them itself (fragment_post_extras).
   */
  extras?: Partial<PostExtras>;
  /** Following: "Juno reposted" above the post. */
  repostedBy?: FeedReposter | null;
  /** After a repost or undo (the feed keeps its cached copy in step). */
  onRepostedChange?: (reposted: boolean) => void;
  /** Tags the reader muted: the text stays covered until they choose to see it. */
  mutedTags?: string[];
  /** The viewer moderates this post's community (its URL name): "Remove from community". */
  moderateCommunity?: string | null;
};

export default function Post({
  postId,
  avatar_url,
  username,
  displayName = null,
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
  kicker = null,
  isOwnHint = false,
  initialReactions,
  onReactionsChange,
  initialCommentCount,
  initialUserCommented,
  visibility: visibilityProp = null,
  extras: extrasProp,
  repostedBy = null,
  onRepostedChange,
  mutedTags = [],
  moderateCommunity = null,
  isSensitive: isSensitiveProp,
}: PostProps) {
  // Hooks
  const router = useRouter();
  const supabase = createClient();

  // State management
  const [isCurrentUserPost, setIsCurrentUserPost] = useState(isOwnHint);
  const [blurred, setBlurred] = useState(nsfw && blur);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showModRemove, setShowModRemove] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleted, setIsDeleted] = useState(false);
  const [isDataLoading, setIsDataLoading] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [fetchedExtras, setFetchedExtras] = useState<Partial<PostExtras> | null>(null);
  const extras: Partial<PostExtras> = extrasProp ?? fetchedExtras ?? {};
  const visibility = visibilityProp ?? extras.visibility ?? "public";
  const anonymous = isAnonymousAuthor(authorId);
  const readerPrefs = useReaderPrefs();
  const [cwOpen, setCwOpen] = useState(false);
  const [mutedOpen, setMutedOpen] = useState(false);
  // The people sheet (long press a reaction, or the menu's Who reacted).
  const [peopleTab, setPeopleTab] = useState<string | null>(null);
  const [fetchedSensitive, setFetchedSensitive] = useState(false);
  const isSensitive = isSensitiveProp ?? fetchedSensitive;

  // Initialize state with pre-fetched data
  const [baseState, setBaseState] = useState<PostState>({
    reactions: initialReactions ?? placeholderReactionSummary(),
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
      toast({ title: DELETE_POST_CONFIRM.done });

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
            ? loadReactionRows(supabase as unknown as SupabaseClient, [postId])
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
        if (summaries?.[postId]) {
          stateUpdate.reactions = summaries[postId].reactions;
          setFetchedSensitive(summaries[postId].isSensitive);
        }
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

  // Edited, reposts and the quoted post, when the page didn't pass them.
  useEffect(() => {
    if (extrasProp !== undefined) return;
    let cancelled = false;
    supabase
      .rpc("fragment_post_extras", { p_fragment_ids: [postId] })
      .then(({ data, error }) => {
        const row = !error && Array.isArray(data) ? (data[0] as PostExtrasRow | undefined) : undefined;
        if (!cancelled && row) setFetchedExtras(extrasFromRow(row));
      });
    return () => {
      cancelled = true;
    };
  }, [extrasProp, postId, supabase]);

  // Update blurred state when nsfw or blur props change
  useEffect(() => {
    setBlurred(nsfw && blur);
  }, [nsfw, blur]);


  // Tap a reaction: set it, switch to it, or remove it if it's yours.
  const handleReact = useCallback(
    async (key: string) => {
      if (isPending) return;
      const previous = baseState.reactions;
      const next = reactionAfterTap(previous.viewerReaction, key);
      // Reactions off: only removing your own still works.
      if (!reactionsAllowed && next !== null) {
        toast({ title: REACTIONS_OFF_NOTE });
        return;
      }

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
          throw new Error(result.error || REACTION_FAILED_NOTE);
        }
        const confirmed = result.data.reactions;
        setBaseState((prev) => ({ ...prev, reactions: confirmed }));
        onReactionsChange?.(confirmed);
      } catch (error) {
        setBaseState((prev) => ({ ...prev, reactions: previous }));
        startTransition(() => {
          updateOptimisticState({ reactions: previous });
        });
        const message = error instanceof Error ? error.message : "";
        toast({ title: /reactions are off/i.test(message) ? REACTIONS_OFF_NOTE : REACTION_FAILED_NOTE });
      }
    },
    [
      reactionsAllowed,
      onReactionsChange,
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
        toast({ title: result.error || "Couldn't save that" });
      } else {
        toast({ title: savedToast(!previousSaved) });
      }
    } catch {
      setIsSaved(previousSaved);
      toast({ title: "Couldn't save that" });
    }
  }, [isSaved, postId]);


  // If this post has been deleted, don't render it
  if (isDeleted) {
    return null;
  }

  // Covers, outermost first (shared with the app): a muted tag, then the CW.
  const mutedClosed = mutedTags.length > 0 && !mutedOpen && !isCurrentUserPost;
  const cwClosed =
    !!contentWarning &&
    !cwOpen &&
    !isCurrentUserPost &&
    !(readerPrefs.loaded && readerPrefs.expandContentWarnings);

  // In the feed the whole card opens the post (keyboard users have the
  // time link); clicks on its controls and selecting text don't.
  const openPost = (event: React.MouseEvent<HTMLElement>) => {
    if (isExpanded || referenceOnly) return;
    const target = event.target as HTMLElement;
    if (target.closest("a, button, input, textarea, label, [role='menu'], [role='menuitem'], [role='dialog']")) return;
    if (window.getSelection()?.toString()) return;
    router.push(`/post/${postId}`);
  };

  return (
    <Card
      as="article"
      light
      interactive={!isExpanded && !referenceOnly}
      padding="none"
      onClick={openPost}
      aria-label={anonymous ? "Post by Anonymous" : username ? `Post by ${personName(displayName, username)}` : "Post"}
      className={cn(
        "flex flex-col gap-3",
        isExpanded ? "p-5" : "px-[18px] pb-2.5 pt-[18px]",
      )}
    >
      {repostedBy && <RepostLine reposter={repostedBy} viewerId={currentUser?.id} />}
      <header className="flex items-start gap-2">
        <PostAuthor
          postId={postId}
          username={username}
          displayName={anonymous ? null : displayName}
          avatarUrl={avatar_url || null}
          timestamp={timestamp}
          anonymous={anonymous}
          isOwn={isCurrentUserPost}
          community={groupId && groupName ? { name: groupName } : null}
          visibility={visibility}
          edited={!!extras.editedAt}
          sensitive={isSensitive}
          size={isExpanded ? "page" : "feed"}
        />
        {!referenceOnly && (
          <PostMenu
            postId={postId}
            authorId={authorId}
            username={username}
            displayName={displayName}
            currentUser={currentUser}
            isOwn={isCurrentUserPost}
            anonymous={anonymous}
            isSaved={isSaved}
            onToggleSave={currentUser ? handleToggleSave : undefined}
            onDelete={() => setShowDeleteConfirm(true)}
            onWhoReacted={currentUser ? () => setPeopleTab(REACTIONS_TAB) : undefined}
            onRemoveFromCommunity={moderateCommunity ? () => setShowModRemove(true) : undefined}
          />
        )}
      </header>

      {kicker && (
        <Link
          href={kicker.href}
          className="self-start text-label uppercase text-coral-ink underline-offset-2 hover:underline"
        >
          {kicker.label}
        </Link>
      )}

      {(nsfw || (contentWarning && !cwClosed && !mutedClosed)) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {nsfw && <NsfwChip />}
          {contentWarning && !cwClosed && !mutedClosed && <CwChip label={contentWarning} />}
        </div>
      )}

      {mutedClosed ? (
        <ContentWarningGate cover={{ kind: "muted", tags: mutedTags }} onOpen={() => setMutedOpen(true)} />
      ) : cwClosed ? (
        <ContentWarningGate warning={contentWarning!} onOpen={() => setCwOpen(true)} />
      ) : (
        <PostContent
          postId={postId}
          title={title}
          content={content}
          truncate={truncate}
          isExpanded={isExpanded}
          blurred={blurred}
          onReveal={() => setBlurred(false)}
        />
      )}

      {extras.quote && !cwClosed && !mutedClosed && !blurred && <QuoteCard quote={extras.quote} blurNsfw={blur} />}

      {!referenceOnly && (
        <PostActions
          postId={postId}
          reactions={optimisticState.reactions}
          reactionsAllowed={reactionsAllowed}
          busy={isPending || isDataLoading}
          onReact={handleReact}
          commentsAllowed={commentsAllowed}
          commentCount={optimisticState.commentCount}
          hasCommented={optimisticState.hasCommented}
          // Reply opens the post with the comment box ready (as in the app).
          onReply={isExpanded ? undefined : () => router.push(`/post/${postId}#reply`)}
          peopleTab={peopleTab}
          onPeopleTab={setPeopleTab}
          isSensitive={isSensitive}
          authorName={anonymous ? null : personName(displayName, username)}
          variant={isExpanded ? "page" : "feed"}
          hidden={blurred || cwClosed || mutedClosed}
          signedIn={!!currentUser}
          repost={
            currentUser
              ? {
                  canRepost: canRepost({
                    visibility,
                    isAnonymous: anonymous,
                    allowReposts: extras.allowReposts,
                    isSensitive,
                  }),
                  isOwn: isCurrentUserPost,
                  reposted: !!extras.viewerReposted,
                  count: extras.repostCount ?? 0,
                  onRepostedChange: (reposted) => {
                    setFetchedExtras((e) => ({ ...(extrasProp ?? e ?? {}), viewerReposted: reposted }));
                    onRepostedChange?.(reposted);
                  },
                }
              : undefined
          }
        />
      )}


      {deleteError && (
        <p role="alert" className="text-ui text-destructive">
          {deleteError}
        </p>
      )}
      {moderateCommunity && (
        <ConfirmDialog
          open={showModRemove}
          onOpenChange={setShowModRemove}
          title={COMMUNITY_MOD_TEXT.removePostConfirm.title}
          description={COMMUNITY_MOD_TEXT.removePostConfirm.body}
          confirmLabel={COMMUNITY_MOD_TEXT.removePostConfirm.confirm}
          variant="destructive"
          onConfirm={async () => {
            const result = await removeCommunityPostAction(moderateCommunity, postId);
            toast({ title: result.success ? COMMUNITY_MOD_TEXT.removePostConfirm.done : result.error || "Couldn't remove it" });
            if (result.success) router.push(`/connect/${moderateCommunity}`);
          }}
        />
      )}
      <ConfirmDialog
        open={showDeleteConfirm}
        onOpenChange={setShowDeleteConfirm}
        title={DELETE_POST_CONFIRM.title}
        description={DELETE_POST_CONFIRM.body}
        confirmLabel={DELETE_POST_CONFIRM.confirm}
        variant="destructive"
        isLoading={isDeleting}
        onConfirm={handleDeletePost}
      />
    </Card>
  );
}

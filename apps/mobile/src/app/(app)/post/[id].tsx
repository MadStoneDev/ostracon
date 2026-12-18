import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { FlatList, View } from "react-native";
import { KeyboardAvoid } from "@/components/Keyboard";
import { friendlyError } from "@/api/http";
import { loadComments, loadPosts, postsApi, type CommentRow, type FeedPost } from "@/api/posts";
import { CommentItem, commentAuthorLabel } from "@/components/CommentItem";
import { CrisisPanel } from "@/components/CrisisPanel";
import { PostCard } from "@/components/PostCard";
import { ReplyBox } from "@/components/ReplyBox";
import { SeriesNav } from "@/components/SeriesNav";
import { canModerateCommunity } from "@/api/community-admin";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { Divider, EmptyState, ErrorNote, Loading, Screen, Txt } from "@/components/ui";
import { textToHtml } from "@/lib/html";
import { threadComments } from "@ostracon/shared/comment-threads";
import { replyAsLabel } from "@ostracon/shared/posting-as";
import { NO_COMMENTS_YET, POST_UNAVAILABLE, commentsOffNote } from "@ostracon/shared/post-rules";
import { useSession } from "@/state/accounts";
import { useCached, viewCache } from "@/state/cache";
import { commentsKey, evictSensitive, patchPostEverywhere, postKey } from "@ostracon/shared/view-cache";
import { useColors, useTheme } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";

type Item = { kind: "comment"; comment: CommentRow; isReply: boolean };

/** A post and its comments (replies one level deep), with the reply box. */
export default function PostScreen() {
  const { id, care, comment: target, reply } = useLocalSearchParams<{ id: string; care?: string; comment?: string; reply?: string }>();
  const listRef = useRef<FlatList<Item>>(null);
  const c = useColors();
  const { reduceMotion } = useTheme();
  const { api, supabase, userId, account } = useSession();
  const toast = useToast();
  const [replyTo, setReplyTo] = useState<CommentRow | null>(null);
  const [crisis, setCrisis] = useState<"post" | "comment" | null>(care === "post" || care === "comment" ? care : null);

  // The post from the cache at once (the feed's copy, seeded on press-in),
  // and the post and its comments fetched side by side (F.20).
  const postQ = useCached<FeedPost | null>(userId, postKey(id), async () => {
    const [fresh] = await loadPosts(supabase, [id], userId);
    if (fresh) evictSensitive(viewCache, [fresh]);
    return fresh ?? null;
  });
  const commentsQ = useCached<CommentRow[]>(userId, commentsKey(id), () => loadComments(supabase, id, userId));
  const post = postQ.data ?? null;
  // You run the post's community: Remove on its comments (F.28).
  const modCommunityId = postQ.data?.community?.id ?? null;
  const moderates = useCached<boolean>(userId, modCommunityId ? `moderates:${modCommunityId}` : null, () =>
    canModerateCommunity(supabase, modCommunityId!, userId),
  );
  const comments = useMemo(() => commentsQ.data ?? [], [commentsQ.data]);
  const setComments = commentsQ.mutate;
  const state: "loading" | "ready" | "missing" | "error" =
    postQ.data ? "ready" : postQ.data === null ? "missing" : postQ.error ? "error" : "loading";
  const error = postQ.error ? friendlyError(postQ.error) : null;
  const load = () => void postQ.refresh().then(() => commentsQ.refresh());

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    for (const t of threadComments(comments)) {
      out.push({ kind: "comment", comment: t.comment, isReply: false });
      for (const r of t.replies) out.push({ kind: "comment", comment: r, isReply: true });
    }
    return out;
  }, [comments]);

  // From a notification: bring that comment into view.
  useEffect(() => {
    if (state !== "ready" || !target || !commentsQ.data) return;
    const index = items.findIndex((it) => it.comment.id === target);
    if (index < 0) return;
    const t = setTimeout(() => listRef.current?.scrollToIndex({ index, viewPosition: 0.3, animated: !reduceMotion }), 300);
    return () => clearTimeout(t);
  }, [state, target, items, reduceMotion, commentsQ.data]);

  if (state === "loading") {
    return (
      <Screen>
        <TopBar back title="Post" search={false} />
        <Loading />
      </Screen>
    );
  }
  if (state !== "ready" || !post) {
    return (
      <Screen>
        <TopBar back title="Post" search={false} />
        {state === "error" ? (
          <ErrorNote message={error ?? "Couldn't load this post."} onRetry={load} />
        ) : (
          <EmptyState title={POST_UNAVAILABLE.title} body={POST_UNAVAILABLE.body} />
        )}
      </Screen>
    );
  }

  const asAnonymousAuthor = post.isAnonymous && post.isOwn;
  const moderateCommunity = moderates.data && post.community ? post.community.name : null;
  // Until the comments arrive, the count the feed had (no jump to "0").
  const commentTotal = commentsQ.data ? comments.length : post.commentCount;

  async function send(text: string): Promise<boolean> {
    try {
      const res = await postsApi.comment(api, id, textToHtml(text), replyTo?.id ?? null);
      if (res.showCrisisResources) setCrisis("comment");
      setReplyTo(null);
      const fresh = await loadComments(supabase, id, userId);
      viewCache.set(userId, commentsKey(id), fresh);
      // The count on every cached copy of the post (the feed behind this screen).
      patchPostEverywhere<FeedPost>(viewCache, userId, id, (p) => ({ ...p, commentCount: fresh.length, viewerCommented: true }));
      return true;
    } catch (e) {
      toast(friendlyError(e));
      return false;
    }
  }

  return (
    <Screen edges={["top", "bottom"]}>
      <TopBar back title="Post" search={false} />
      <KeyboardAvoid>
        <FlatList
          ref={listRef}
          data={items}
          onScrollToIndexFailed={(info) => listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: !reduceMotion })}
          keyExtractor={(it) => it.comment.id}
          ListHeaderComponent={
            <View style={{ gap: 12, marginBottom: 12 }}>
              <PostCard post={post} full onRemoved={() => router.back()} onAuthorHidden={() => router.back()} />
              {post.author && !post.isAnonymous && !post.story ? (
                <SeriesNav postId={post.id} authorId={post.author.id} authorUsername={post.author.username} />
              ) : null}
              {crisis ? (
                <View style={{ paddingHorizontal: SPACE.screen }}>
                  <CrisisPanel context={crisis} onDismiss={() => setCrisis(null)} />
                </View>
              ) : null}
              <Divider />
              <Txt variant="label" style={{ paddingHorizontal: SPACE.screen }}>
                {commentTotal === 1 ? "1 comment" : `${commentTotal} comments`}
              </Txt>
            </View>
          }
          renderItem={({ item }) => (
            <View style={{ paddingHorizontal: SPACE.screen, paddingVertical: 6, backgroundColor: item.comment.id === target ? c.coralTint : "transparent" }}>
              <CommentItem
                comment={item.comment}
                isReply={item.isReply}
                onReply={post.commentsOpen ? () => setReplyTo(item.comment) : undefined}
                onDeleted={() => setComments((cs) => cs?.filter((x) => x.id !== item.comment.id && x.parent_id !== item.comment.id))}
                onEdited={(content) => setComments((cs) => cs?.map((x) => (x.id === item.comment.id ? { ...x, content, is_edited: true } : x)))}
                isAuthor={!!post.author && item.comment.user_id === post.author.id && !post.isAnonymous}
                moderateCommunity={moderateCommunity}
              />
            </View>
          )}
          ListEmptyComponent={
            commentsQ.loading ? (
              <Loading label="Loading comments" />
            ) : post.commentsOpen ? (
              <Txt variant="meta" style={{ textAlign: "center", padding: 24 }}>
                {NO_COMMENTS_YET}
              </Txt>
            ) : undefined
          }
          contentContainerStyle={{ paddingBottom: 24 }}
          keyboardShouldPersistTaps="handled"
        />
        <ReplyBox
          mentions
          placeholder={replyAsLabel(account.username, asAnonymousAuthor)}
          anonymousAuthor={asAnonymousAuthor}
          replyingTo={replyTo ? commentAuthorLabel(replyTo) : null}
          onCancelReply={() => setReplyTo(null)}
          onSend={send}
          disabled={!post.commentsOpen}
          disabledText={commentsOffNote(commentTotal)}
          autoFocus={reply === "1"}
          avatarSize={36}
        />
      </KeyboardAvoid>
    </Screen>
  );
}

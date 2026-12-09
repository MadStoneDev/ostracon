import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, View } from "react-native";
import { friendlyError } from "@/api/http";
import { loadComments, loadPosts, postsApi, type CommentRow, type FeedPost } from "@/api/posts";
import { CommentItem, commentAuthorLabel } from "@/components/CommentItem";
import { CrisisPanel } from "@/components/CrisisPanel";
import { PostCard } from "@/components/PostCard";
import { ReplyBox } from "@/components/ReplyBox";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { Divider, EmptyState, ErrorNote, Loading, Screen, Txt } from "@/components/ui";
import { textToHtml } from "@/lib/html";
import { threadComments } from "@ostracon/shared/comment-threads";
import { replyAsLabel } from "@ostracon/shared/posting-as";
import { useSession } from "@/state/accounts";
import { useColors, useTheme } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";

type Item = { kind: "comment"; comment: CommentRow; isReply: boolean };

/** A post and its comments (replies one level deep), with the reply box. */
export default function PostScreen() {
  const { id, care, comment: target } = useLocalSearchParams<{ id: string; care?: string; comment?: string }>();
  const listRef = useRef<FlatList<Item>>(null);
  const c = useColors();
  const { reduceMotion } = useTheme();
  const { api, supabase, userId, account } = useSession();
  const toast = useToast();
  const [post, setPost] = useState<FeedPost | null>(null);
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<CommentRow | null>(null);
  const [crisis, setCrisis] = useState<"post" | "comment" | null>(care === "post" || care === "comment" ? care : null);

  const load = useCallback(async () => {
    try {
      const [p] = await loadPosts(supabase, [id], userId);
      if (!p) {
        setState("missing");
        return;
      }
      setPost(p);
      setComments(await loadComments(supabase, id, userId));
      setState("ready");
    } catch (e) {
      setError(friendlyError(e));
      setState("error");
    }
  }, [id, supabase, userId]);

  useEffect(() => {
    load();
  }, [load]);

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
    if (state !== "ready" || !target) return;
    const index = items.findIndex((it) => it.comment.id === target);
    if (index < 0) return;
    const t = setTimeout(() => listRef.current?.scrollToIndex({ index, viewPosition: 0.3, animated: !reduceMotion }), 300);
    return () => clearTimeout(t);
  }, [state, target, items, reduceMotion]);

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
          <EmptyState title="This post isn't available" body="It may have been deleted, or it's not visible to you." />
        )}
      </Screen>
    );
  }

  const asAnonymousAuthor = post.isAnonymous && post.isOwn;

  async function send(text: string): Promise<boolean> {
    try {
      const res = await postsApi.comment(api, id, textToHtml(text), replyTo?.id ?? null);
      if (res.showCrisisResources) setCrisis("comment");
      setReplyTo(null);
      setComments(await loadComments(supabase, id, userId));
      return true;
    } catch (e) {
      toast(friendlyError(e));
      return false;
    }
  }

  return (
    <Screen edges={["top", "bottom"]}>
      <TopBar back title={post.title ?? "Post"} search={false} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }} keyboardVerticalOffset={0}>
        <FlatList
          ref={listRef}
          data={items}
          onScrollToIndexFailed={(info) => listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: !reduceMotion })}
          keyExtractor={(it) => it.comment.id}
          ListHeaderComponent={
            <View style={{ gap: 12, marginBottom: 12 }}>
              <PostCard post={post} full onRemoved={() => router.back()} onAuthorHidden={() => router.back()} />
              {crisis ? (
                <View style={{ paddingHorizontal: SPACE.screen }}>
                  <CrisisPanel context={crisis} onDismiss={() => setCrisis(null)} />
                </View>
              ) : null}
              <Divider />
              <Txt variant="label" style={{ paddingHorizontal: SPACE.screen }}>
                {comments.length === 1 ? "1 comment" : `${comments.length} comments`}
              </Txt>
            </View>
          }
          renderItem={({ item }) => (
            <View style={{ paddingHorizontal: SPACE.screen, paddingVertical: 6, backgroundColor: item.comment.id === target ? c.coralTint : "transparent" }}>
              <CommentItem
                comment={item.comment}
                isReply={item.isReply}
                onReply={post.commentsOpen ? () => setReplyTo(item.comment) : undefined}
                onDeleted={() => setComments((cs) => cs.filter((x) => x.id !== item.comment.id && x.parent_id !== item.comment.id))}
              />
            </View>
          )}
          ListEmptyComponent={
            post.commentsOpen ? (
              <Txt variant="meta" style={{ textAlign: "center", padding: 24 }}>
                No comments yet.
              </Txt>
            ) : undefined
          }
          contentContainerStyle={{ paddingBottom: 24 }}
          keyboardShouldPersistTaps="handled"
        />
        <ReplyBox
          placeholder={replyAsLabel(account.username, asAnonymousAuthor)}
          anonymousAuthor={asAnonymousAuthor}
          replyingTo={replyTo ? commentAuthorLabel(replyTo) : null}
          onCancelReply={() => setReplyTo(null)}
          onSend={send}
          disabled={!post.commentsOpen}
          disabledText="Comments are off for this post."
        />
      </KeyboardAvoidingView>
    </Screen>
  );
}

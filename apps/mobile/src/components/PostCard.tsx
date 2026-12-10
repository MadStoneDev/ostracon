import { router } from "expo-router";
import { memo, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { loadComments, type FeedPost } from "@/api/posts";
import { commentsKey, postKey, removePostEverywhere } from "@ostracon/shared/view-cache";
import { useSession } from "@/state/accounts";
import { prefetch, seed, viewCache } from "@/state/cache";
import { useViewerSettings } from "@/hooks/useViewer";
import { parseHtml, previewBlocks } from "@/lib/html";
import { authorLine, coversFor, kickerFor } from "@/lib/post-view";
import { commentsLine } from "@ostracon/shared/post-rules";
import { formatTimeAgo } from "@ostracon/shared/format-time";
import { useColors } from "@/theme/theme";
import { FONTS, MOTION, RADII } from "@/theme/tokens";
import { Covered } from "./Covered";
import { HtmlContent } from "./HtmlContent";
import { IconDots } from "./icons";
import { PostMenu } from "./PostMenu";
import { PostPeopleSheet } from "./PostPeopleSheet";
import { ReactionBar } from "./ReactionBar";
import { Avatar, IconButton, PressScale, Txt } from "./ui";

/** A post in a list: author, kicker, title, text (behind any covers), reactions, comments. */
export const PostCard = memo(function PostCard({
  post,
  full,
  onRemoved,
  onAuthorHidden,
}: {
  post: FeedPost;
  /** The post screen: the whole text, no tap-through. */
  full?: boolean;
  onRemoved?: (id: string) => void;
  onAuthorHidden?: (authorId: string) => void;
}) {
  const c = useColors();
  const viewer = useViewerSettings();
  const [menu, setMenu] = useState(false);
  const [peopleTab, setPeopleTab] = useState<string | null>(null);
  const blocks = useMemo(() => parseHtml(post.content), [post.content]);
  const shown = useMemo(() => (full ? { blocks, truncated: false } : previewBlocks(blocks)), [blocks, full]);
  const covers = coversFor(post, viewer);
  const kicker = kickerFor(post);
  const anonymous = post.isAnonymous;
  const { supabase, userId } = useSession();
  // Press-in: the post screen gets this copy of the post (so it opens
  // with the post already there) and its comments start loading.
  const warm = () => {
    if (full) return;
    seed(userId, postKey(post.id), post);
    prefetch(userId, commentsKey(post.id), () => loadComments(supabase, post.id, userId));
  };
  const open = () => {
    warm();
    router.push(`/post/${post.id}`);
  };
  const openAuthor = () => {
    if (!anonymous && post.author?.username) router.push(`/profile/${post.author.username}`);
  };
  const when = formatTimeAgo(new Date(post.publishedAt));

  const body = (
    <View style={{ gap: 10 }}>
      {kicker ? (
        <Txt variant="label" tone="coral" onPress={post.story ? () => router.push(`/story/${post.story!.id}`) : undefined}>
          {kicker}
        </Txt>
      ) : null}
      {post.title ? (
        <Txt variant="heading" style={{ fontSize: full ? 24 : 20, lineHeight: full ? 30 : 26 }}>
          {post.title}
        </Txt>
      ) : null}
      <Covered covers={covers}>
        <HtmlContent blocks={shown.blocks} size={full ? 19 : 18} selectable={full} />
        {shown.truncated ? (
          <Txt variant="small" tone="coral" style={{ marginTop: 6 }}>
            Read more
          </Txt>
        ) : null}
      </Covered>
    </View>
  );

  return (
    <View
      style={{
        backgroundColor: c.sheet,
        borderRadius: full ? 0 : RADII.card,
        borderWidth: full ? 0 : 1,
        borderColor: c.rule,
        padding: 16,
        gap: 12,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Pressable onPress={openAuthor} disabled={anonymous} accessibilityRole={anonymous ? undefined : "link"} hitSlop={4}>
          <Avatar uri={anonymous ? null : post.author?.avatarUrl} name={anonymous ? "A" : post.author?.username} size={36} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Txt variant="uiStrong" numberOfLines={1} onPress={anonymous ? undefined : openAuthor}>
            {authorLine(post.author, anonymous)}
            {post.isOwn && anonymous ? <Txt variant="meta"> · you</Txt> : null}
          </Txt>
          <Txt variant="meta" numberOfLines={1}>
            {when}
            {post.community ? (
              <Txt variant="meta" onPress={() => router.push(`/community/${post.community!.name}`)}>
                {" "}
                · in {post.community.name}
              </Txt>
            ) : null}
            {post.visibility !== "public" ? ` · ${post.visibility === "ghost" ? "link only" : post.visibility}` : ""}
          </Txt>
        </View>
        <IconButton icon={IconDots} label="More options" tone="pencil" onPress={() => setMenu(true)} />
      </View>

      {full ? (
        body
      ) : (
        <PressScale scale={MOTION.pressCard} onPressIn={warm} onPress={open} accessibilityRole="button" accessibilityHint="Opens the post and its comments">
          {body}
        </PressScale>
      )}

      {/* A thin rule between the content and the reactions. */}
      <View style={{ gap: 2, borderTopWidth: 1, borderTopColor: c.rule, paddingTop: 4 }}>
        <ReactionBar postId={post.id} summary={post.reactions} open={post.reactionsOpen} onPeople={setPeopleTab} />
        {/* "9 comments · Reply", or "Comments off" (Feed.dc.html). */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Pressable
            onPressIn={full ? undefined : warm}
            onPress={full ? undefined : open}
            disabled={full}
            accessibilityRole={full ? "text" : "button"}
            style={{ justifyContent: "center", minHeight: full ? 24 : 40 }}
            hitSlop={full ? undefined : 4}
          >
            <Txt variant="small" tone="pencil">
              {commentsLine(post.commentsOpen, post.commentCount)}
            </Txt>
          </Pressable>
          {!full && post.commentsOpen ? (
            <>
              <Txt variant="small" tone="pencil" importantForAccessibility="no" accessibilityElementsHidden>
                ·
              </Txt>
              <Pressable
                onPressIn={warm}
                onPress={() => router.push({ pathname: "/post/[id]", params: { id: post.id, reply: "1" } })}
                accessibilityRole="button"
                accessibilityLabel="Reply"
                style={{ justifyContent: "center", minHeight: 40 }}
                hitSlop={4}
              >
                <Txt variant="small" tone="pencil" style={{ fontFamily: FONTS.sansMedium }}>
                  Reply
                </Txt>
              </Pressable>
            </>
          ) : null}
        </View>
      </View>
      <PostPeopleSheet postId={post.id} set={post.reactions.set} tab={peopleTab} onClose={() => setPeopleTab(null)} />
      <PostMenu
        post={post}
        open={menu}
        onClose={() => setMenu(false)}
        onRemoved={() => {
          // Out of every cached list too, so going back doesn't show it.
          removePostEverywhere(viewCache, userId, post.id);
          onRemoved?.(post.id);
        }}
        onAuthorHidden={onAuthorHidden}
      />
    </View>
  );
});

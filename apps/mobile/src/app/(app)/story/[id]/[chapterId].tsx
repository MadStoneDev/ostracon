import { router, useLocalSearchParams } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from "react-native";
import { friendlyError } from "@/api/http";
import { loadPosts, type FeedPost } from "@/api/posts";
import { storiesApi, type StoryDetail } from "@/api/stories";
import { Covered } from "@/components/Covered";
import { HtmlContent } from "@/components/HtmlContent";
import { IconChevronLeft, IconListDetails, IconMessageCircle, IconMoon, IconSun, IconTextSize } from "@/components/icons";
import { ReactionBar } from "@/components/ReactionBar";
import { Button, Divider, EmptyState, ErrorNote, IconButton, Loading, Screen, Txt } from "@/components/ui";
import { useViewerSettings } from "@/hooks/useViewer";
import { parseHtml } from "@/lib/html";
import { haptics } from "@/lib/haptics";
import { coversFor } from "@/lib/post-view";
import { chapterLabel, minutesLabel, neighbours, offsetFor, scrollPosition, shouldSendProgress, type ProgressSaver } from "@/lib/reading";
import {
  READER_TEXT_LABELS,
  READER_TEXT_PX,
  READER_TEXT_SIZE_KEY,
  nextReaderTextSize,
  parseReaderTextSize,
  type ReaderTextSize,
} from "@ostracon/shared/reader-text-size";
import { useSession } from "@/state/accounts";
import { useColors, useTheme } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";

const SIZE_KEY = READER_TEXT_SIZE_KEY.replace(/:/g, ".");

/** The chapter reader: text size, night, progress saved as you read, next chapter. */
export default function Reader() {
  const c = useColors();
  const { scheme, setAppearance } = useTheme();
  const { id, chapterId, at } = useLocalSearchParams<{ id: string; chapterId: string; at?: string }>();
  const { api, supabase, userId } = useSession();
  const viewer = useViewerSettings();
  const [story, setStory] = useState<StoryDetail | null>(null);
  const [chapter, setChapter] = useState<FeedPost | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState<ReaderTextSize>("m");
  const [progress, setProgress] = useState(0);
  const scroll = useRef<ScrollViewInstance>(null);
  const saver = useRef<ProgressSaver>({ lastSentAt: 0, lastSent: null });
  const position = useRef(0);
  const layout = useRef({ content: 0, viewport: 0 });
  const restored = useRef(false);

  useEffect(() => {
    SecureStore.getItemAsync(SIZE_KEY).then((v) => setSize(parseReaderTextSize(v)));
  }, []);

  const load = useCallback(async () => {
    try {
      const [s, posts] = await Promise.all([storiesApi.get(api, id), loadPosts(supabase, [chapterId], userId)]);
      setStory(s);
      if (!posts[0]) {
        setState("missing");
        return;
      }
      setChapter(posts[0]);
      setState("ready");
    } catch (e) {
      if ((e as { status?: number }).status === 404) setState("missing");
      else {
        setError(friendlyError(e));
        setState("error");
      }
    }
  }, [api, supabase, id, chapterId, userId]);

  useEffect(() => {
    load();
  }, [load]);

  const save = useCallback(
    (force: boolean) => {
      const pos = position.current;
      const now = Date.now();
      if (!shouldSendProgress(saver.current, pos, now, force)) return;
      saver.current = { lastSentAt: now, lastSent: pos };
      storiesApi.saveProgress(api, id, chapterId, pos).catch(() => {});
    },
    [api, id, chapterId],
  );

  // Save on open (once loaded), on background and on leaving.
  useEffect(() => {
    if (state !== "ready") return;
    save(true);
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") save(true);
    });
    return () => {
      sub.remove();
      save(true);
    };
  }, [state, save]);

  const blocks = useMemo(() => parseHtml(chapter?.content), [chapter?.content]);

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    layout.current = { content: contentSize.height, viewport: layoutMeasurement.height };
    const pos = scrollPosition(contentOffset.y, contentSize.height, layoutMeasurement.height);
    position.current = pos;
    setProgress(pos);
    save(false);
  }

  function restore(contentHeight: number) {
    layout.current.content = contentHeight;
    if (restored.current || !layout.current.viewport) return;
    restored.current = true;
    const target = Number(at ?? 0);
    if (target > 0.02) scroll.current?.scrollTo({ y: offsetFor(target, contentHeight, layout.current.viewport), animated: false });
  }

  function changeSize() {
    haptics.selection();
    const next = nextReaderTextSize(size);
    setSize(next);
    SecureStore.setItemAsync(SIZE_KEY, next);
  }

  const header = (
    <View style={{ flexDirection: "row", alignItems: "center", height: 52, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: c.rule }}>
      <IconButton icon={IconChevronLeft} label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace(`/story/${id}`))} />
      <Txt variant="small" tone="pencil" numberOfLines={1} style={{ flex: 1, textAlign: "center" }}>
        {story?.story.title ?? ""}
      </Txt>
      <IconButton icon={IconTextSize} label={`Text size: ${READER_TEXT_LABELS[size]}. Tap to change`} onPress={changeSize} />
      <IconButton
        icon={scheme === "night" ? IconSun : IconMoon}
        label={scheme === "night" ? "Day" : "Night"}
        onPress={() => {
          haptics.selection();
          setAppearance(scheme === "night" ? "day" : "night");
        }}
      />
      <IconButton icon={IconListDetails} label="Contents" onPress={() => router.replace(`/story/${id}`)} />
    </View>
  );

  if (state !== "ready" || !chapter || !story) {
    return (
      <Screen>
        {header}
        {state === "loading" ? (
          <Loading />
        ) : state === "error" ? (
          <ErrorNote message={error ?? "Couldn't load this chapter."} onRetry={load} />
        ) : (
          <EmptyState title="This chapter isn't available" />
        )}
      </Screen>
    );
  }

  const meta = story.chapters.find((x) => x.id === chapterId);
  const { next, prev } = neighbours(story.chapters, chapterId);
  const px = READER_TEXT_PX[size];

  return (
    <Screen>
      {header}
      <View style={{ height: 2, backgroundColor: c.rule }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
        <View style={{ height: 2, width: `${Math.round(progress * 100)}%`, backgroundColor: c.coral }} />
      </View>
      <ScrollView
        ref={scroll}
        onScroll={onScroll}
        scrollEventThrottle={250}
        onLayout={(e) => (layout.current.viewport = e.nativeEvent.layout.height)}
        onContentSizeChange={(_, h) => restore(h)}
        contentContainerStyle={{ paddingHorizontal: SPACE.screen + 4, paddingTop: 28, paddingBottom: 48, gap: 20 }}
      >
        <View style={{ gap: 6 }}>
          <Txt variant="label" tone="coral">
            {meta ? chapterLabel({ ...meta, title: null }) : "Chapter"}
            {meta?.minutesToRead ? ` · ${minutesLabel(meta.minutesToRead)}` : ""}
          </Txt>
          <Txt variant="title" accessibilityRole="header">
            {chapter.title ?? meta?.title ?? story.story.title}
          </Txt>
        </View>
        <Covered covers={coversFor(chapter, viewer)}>
          <HtmlContent blocks={blocks} size={px} lineHeight={1.65} selectable />
        </Covered>
        <Divider />
        <ReactionBar postId={chapter.id} summary={chapter.reactions} open={chapter.reactionsOpen} />
        <Button
          label={chapter.commentsOpen ? `Comments (${chapter.commentCount})` : "Comments are off"}
          kind="ghost"
          icon={IconMessageCircle}
          onPress={() => router.push(`/post/${chapter.id}`)}
        />
        <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
          {prev ? <Button label="Previous" kind="secondary" onPress={() => router.replace(`/story/${id}/${prev.id}`)} /> : null}
          {next ? (
            <Button label={`Next: ${chapterLabel(next)}`} kind="coral" onPress={() => {
              position.current = 1;
              save(true);
              router.replace(`/story/${id}/${next.id}`);
            }} />
          ) : (
            <Txt variant="meta" style={{ alignSelf: "center" }}>
              {story.story.status === "complete" ? "The end." : "That's the latest chapter. Follow the story to hear about the next."}
            </Txt>
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}

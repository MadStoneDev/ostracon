import { router, useLocalSearchParams } from "expo-router";
import type { ReactNode } from "react";
import * as SecureStore from "expo-secure-store";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from "react-native";
import { friendlyError } from "@/api/http";
import { loadPosts, type FeedPost } from "@/api/posts";
import { storiesApi, type StoryDetail } from "@/api/stories";
import { Covered } from "@/components/Covered";
import { HtmlContent } from "@/components/HtmlContent";
import { FollowStoryButton } from "@/components/FollowStoryButton";
import { IconChevronLeft, IconListDetails, IconMessage, IconMoon, IconPalette, IconSun, IconTextSize } from "@/components/icons";
import { Tag } from "@/components/PostBits";
import { PostPeopleSheet } from "@/components/PostPeopleSheet";
import { ReactionBar } from "@/components/ReactionBar";
import { ReaderStyleSheet } from "@/components/ReaderStyleSheet";
import { Button, Divider, EmptyState, ErrorNote, IconButton, Loading, PressScale, Screen, Txt } from "@/components/ui";
import { useReaderStyle } from "@/hooks/useReaderStyle";
import { useViewerSettings } from "@/hooks/useViewer";
import { parseHtml } from "@/lib/html";
import { haptics } from "@/lib/haptics";
import { coversFor } from "@/lib/post-view";
import { readerPalette } from "@/lib/reader-style";
import { minutesLabel, neighbours, offsetFor, scrollPosition, shouldSendProgress, type ProgressSaver } from "@/lib/reading";
import { chapterCommentsLabel, chapterEndLabel, chapterTitle } from "@ostracon/shared/story-rules";
import { personName } from "@ostracon/shared/display-name";
import { READER_STYLE_COPY } from "@ostracon/shared/reader-style";
import { REACTIONS_TAB } from "@ostracon/shared/post-people";
import {
  READER_TEXT_LABELS,
  READER_TEXT_PX,
  READER_TEXT_SIZE_KEY,
  nextReaderTextSize,
  parseReaderTextSize,
  type ReaderTextSize,
} from "@ostracon/shared/reader-text-size";
import { useSession } from "@/state/accounts";
import { PaletteProvider, useColors, useTheme } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";

const SIZE_KEY = READER_TEXT_SIZE_KEY.replace(/:/g, ".");

/**
 * The chapter reader (Reader.dc.html, as the web's
 * apps/web/src/app/(private)/story/[id]/[chapter]/page.tsx): "Chapter 4 of
 * 9" with text size and night, a progress bar through the story, progress
 * saved as you read, and Previous / Next at the bottom. Supporters also get
 * a palette button: themes and fonts for this page (G.2).
 */
export default function Reader() {
  const { scheme } = useTheme();
  const reader = useReaderStyle();
  const colors = useMemo(() => readerPalette(reader.style.theme, scheme), [reader.style.theme, scheme]);
  return (
    <PaletteProvider colors={colors}>
      <Chapter reader={reader} />
    </PaletteProvider>
  );
}

function Chapter({ reader }: { reader: ReturnType<typeof useReaderStyle> }) {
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
  // Who reacted (a long press on the reaction bar).
  const [people, setPeople] = useState(false);
  const [styling, setStyling] = useState(false);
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

  const place = story ? neighbours(story.chapters, chapterId) : { prev: null, next: null, index: -1, total: 0 };
  const header = (
    <View style={{ flexDirection: "row", alignItems: "center", height: 52, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: c.rule }}>
      <IconButton icon={IconChevronLeft} label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace(`/story/${id}`))} />
      <Txt variant="small" tone="pencil" numberOfLines={1} style={{ flex: 1, textAlign: "center", fontVariant: ["tabular-nums"] }}>
        {place.index >= 0 ? `Chapter ${place.index + 1} of ${place.total}` : ""}
      </Txt>
      <IconButton icon={IconTextSize} label={`Text size: ${READER_TEXT_LABELS[size]}. Tap to change`} onPress={changeSize} />
      {reader.allowed ? <IconButton icon={IconPalette} label={READER_STYLE_COPY.title} onPress={() => setStyling(true)} /> : null}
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

  // The text waits for its font, so your place in it is right.
  const waiting = state === "loading" || (state === "ready" && !reader.ready);
  if (state !== "ready" || waiting || !chapter || !story) {
    return (
      <Screen>
        {header}
        {waiting ? (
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
  const { next, prev, index, total } = place;
  const number = index >= 0 ? index + 1 : (meta?.number ?? null);
  const px = READER_TEXT_PX[size];
  // Through the whole story: the chapters before this one, plus this far in.
  const overall = total > 0 && index >= 0 ? Math.min(100, ((index + progress) / total) * 100) : progress * 100;
  const author = story.author;
  const minutes = minutesLabel(meta?.minutesToRead ?? null);
  const goNext = () => {
    if (!next) return;
    position.current = 1;
    save(true);
    router.replace(`/story/${id}/${next.id}`);
  };

  return (
    <Screen edges={["top", "bottom"]}>
      {header}
      <View
        style={{ height: 3, backgroundColor: c.rule }}
        accessibilityRole="progressbar"
        accessibilityLabel="Progress through the story"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(overall) }}
      >
        <View style={{ height: 3, width: `${Math.round(overall)}%`, backgroundColor: c.coral, borderRadius: RADII.pill }} />
      </View>
      <ScrollView
        ref={scroll}
        onScroll={onScroll}
        scrollEventThrottle={250}
        onLayout={(e) => (layout.current.viewport = e.nativeEvent.layout.height)}
        onContentSizeChange={(_, h) => restore(h)}
        contentContainerStyle={{ paddingHorizontal: SPACE.screen + 4, paddingTop: 26, paddingBottom: 32, gap: 18 }}
      >
        <View style={{ gap: 8 }}>
          <Txt variant="label" tone="coral" onPress={() => router.replace(`/story/${id}`)} accessibilityRole="link">
            {story.story.title}
          </Txt>
          <Txt variant="title" accessibilityRole="header" style={{ fontFamily: reader.fonts.medium }}>
            {chapterTitle(chapter.title ?? meta?.title, number)}
          </Txt>
          <Txt variant="small" tone="pencil">
            {author ? (
              <Txt variant="small" tone="pencil" onPress={() => router.push(`/profile/${author.username}`)} accessibilityRole="link">
                {personName(author.displayName, author.username)}
              </Txt>
            ) : null}
            {author && minutes ? " · " : ""}
            {minutes ?? ""}
          </Txt>
          {story.story.contentWarning ? (
            <Tag label={`CW · ${story.story.contentWarning}`} accessibilityLabel={`Content warning: ${story.story.contentWarning}`} />
          ) : null}
        </View>
        <Covered covers={coversFor(chapter, viewer)}>
          <HtmlContent blocks={blocks} size={px} lineHeight={1.65} fonts={reader.fonts} selectable />
        </Covered>
        <Divider />
        <ReactionBar
          postId={chapter.id}
          summary={chapter.reactions}
          open={chapter.reactionsOpen}
          isSensitive={chapter.isSensitive}
          authorName={author ? personName(author.displayName, author.username) : null}
          onPeople={() => setPeople(true)}
        />
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <Button
            label={chapterCommentsLabel(chapter.commentsOpen, chapter.commentCount)}
            kind="ghost"
            icon={IconMessage}
            onPress={() => router.push(`/post/${chapter.id}`)}
          />
          {!story.isOwner && !next ? <FollowStoryButton storyId={id} initialFollowing={story.following} /> : null}
        </View>
      </ScrollView>

      {/* Previous / Next, kept at the bottom (Reader.dc.html). */}
      <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, borderTopWidth: 1, borderTopColor: c.rule, backgroundColor: c.paper }}>
        {prev ? (
          <NavButton
            flex={1}
            kind="outline"
            label="Previous"
            accessibilityLabel={`Previous chapter: ${chapterTitle(prev.title, index)}`}
            onPress={() => router.replace(`/story/${id}/${prev.id}`)}
          />
        ) : (
          <NavButton flex={1} kind="outline" label="Contents" onPress={() => router.replace(`/story/${id}`)} />
        )}
        {next ? (
          <NavButton flex={2} kind="coral" label={`Next · ${chapterTitle(next.title, index + 2)}`} onPress={goNext} />
        ) : (
          <NavButton flex={2} kind="ink" label={chapterEndLabel(story.story.status)} onPress={() => router.replace(`/story/${id}`)} />
        )}
      </View>
      <PostPeopleSheet postId={chapter.id} tab={people ? REACTIONS_TAB : null} onClose={() => setPeople(false)} />
      <ReaderStyleSheet open={styling} onClose={() => setStyling(false)} style={reader.style} onChange={(next) => void reader.change(next)} />
    </Screen>
  );
}

/** One of the reader's bottom buttons: one line, cut short if it's long. */
function NavButton({
  label,
  kind,
  flex,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  kind: "outline" | "coral" | "ink";
  flex: number;
  onPress: () => void;
  accessibilityLabel?: string;
}): ReactNode {
  const c = useColors();
  const palette = {
    outline: { bg: "transparent", fg: c.ink, border: c.ruleStrong },
    coral: { bg: c.coral, fg: c.onCoral, border: c.coral },
    ink: { bg: c.ink, fg: c.paper, border: c.ink },
  }[kind];
  return (
    <PressScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      containerStyle={{ flex, minWidth: 0 }}
      style={{
        height: 48,
        paddingHorizontal: 16,
        borderRadius: RADII.pill,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.bg,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Txt numberOfLines={1} style={{ fontFamily: FONTS.sansMedium, fontSize: 15, color: palette.fg }}>
        {label}
      </Txt>
    </PressScale>
  );
}

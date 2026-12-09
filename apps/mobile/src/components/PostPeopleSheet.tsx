import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, ScrollView, useWindowDimensions, View, type ScrollViewInstance } from "react-native";
import { postsApi } from "@/api/posts";
import { personName } from "@ostracon/shared/display-name";
import { formatCount } from "@ostracon/shared/format-count";
import { COMMENTS_TAB, peopleTabs, type PeopleTab, type PostPerson } from "@ostracon/shared/post-people";
import type { ReactionSetId } from "@ostracon/shared/reactions";
import { useAccounts } from "@/state/accounts";
import { useColors, useTheme } from "@/theme/theme";
import { FONTS, SPACE, TOUCH } from "@/theme/tokens";
import { REACTION_ICONS } from "./ReactionBar";
import { Avatar, Icon, Sheet, Txt } from "./ui";

type TabState = { people: PostPerson[]; nextCursor: string | null; loading: boolean; error: boolean };

/**
 * Who commented on a post or reacted to it (F.18), opened by a long press on
 * a reaction. Tabs: Comments, then each reaction of the post's set, with
 * counts; tap a tab or swipe between them. Each tab loads
 * GET /api/posts/:id/people a page at a time. Accounts you blocked or muted
 * aren't listed.
 */
export function PostPeopleSheet({
  postId,
  set,
  tab: initialTab,
  onClose,
}: {
  postId: string;
  set: ReactionSetId;
  /** The tab to open on; null: closed. */
  tab: string | null;
  onClose: () => void;
}) {
  const open = initialTab !== null;
  return (
    <Sheet open={open} onClose={onClose} title="Comments and reactions" scroll={false}>
      {open ? <PeoplePager key={initialTab} postId={postId} set={set} initialTab={initialTab} onClose={onClose} /> : null}
    </Sheet>
  );
}

function PeoplePager({
  postId,
  set,
  initialTab,
  onClose,
}: {
  postId: string;
  set: ReactionSetId;
  initialTab: string;
  onClose: () => void;
}) {
  const c = useColors();
  const { reduceMotion } = useTheme();
  const { api } = useAccounts();
  const { width, height } = useWindowDimensions();
  const pager = useRef<ScrollViewInstance>(null);
  const [tabs, setTabs] = useState<PeopleTab[]>(() => peopleTabs(set, null));
  const startIndex = Math.max(0, tabs.findIndex((t) => t.key === initialTab));
  const [index, setIndex] = useState(startIndex);
  const [byTab, setByTab] = useState<Record<string, TabState>>({});
  const pageHeight = Math.round(height * 0.55);
  // contentOffset alone isn't reliable on Android: also jump once laid out.
  const placed = useRef(false);

  const load = useCallback(
    async (key: string, cursor: string | null) => {
      setByTab((s) => ({
        ...s,
        [key]: { people: s[key]?.people ?? [], nextCursor: s[key]?.nextCursor ?? null, loading: true, error: false },
      }));
      try {
        const page = await postsApi.people(api, postId, key, cursor);
        setTabs(page.tabs);
        setByTab((s) => ({
          ...s,
          [key]: {
            people: cursor ? [...(s[key]?.people ?? []), ...page.people] : page.people,
            nextCursor: page.nextCursor,
            loading: false,
            error: false,
          },
        }));
      } catch {
        setByTab((s) => ({
          ...s,
          [key]: { people: s[key]?.people ?? [], nextCursor: s[key]?.nextCursor ?? null, loading: false, error: true },
        }));
      }
    },
    [api, postId],
  );

  const currentKey = tabs[index]?.key ?? COMMENTS_TAB;
  const current = byTab[currentKey];
  useEffect(() => {
    if (!current) void load(currentKey, null);
  }, [current, currentKey, load]);

  const goTo = (i: number) => {
    setIndex(i);
    pager.current?.scrollTo({ x: i * width, animated: !reduceMotion });
  };

  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="tablist"
        contentContainerStyle={{ paddingHorizontal: SPACE.screen - 6, gap: 2 }}
        style={{ flexGrow: 0, borderBottomWidth: 1, borderBottomColor: c.rule }}
      >
        {tabs.map((t, i) => {
          const selected = i === index;
          return (
            <Pressable
              key={t.key}
              onPress={() => goTo(i)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={`${t.label}, ${t.count}`}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                height: TOUCH,
                paddingHorizontal: 10,
                borderBottomWidth: 2,
                borderBottomColor: selected ? c.coral : "transparent",
              }}
            >
              {t.icon ? (
                <Icon icon={REACTION_ICONS[t.icon]} size={18} tone={selected ? "ink" : "pencil"} />
              ) : (
                <Txt variant="small" tone={selected ? "ink" : "pencil"} style={{ fontFamily: FONTS.sansMedium }}>
                  {t.label}
                </Txt>
              )}
              <Txt variant="small" tone={selected ? "ink" : "pencil"} style={{ fontFamily: FONTS.sansMedium, fontVariant: ["tabular-nums"] }}>
                {formatCount(t.count)}
              </Txt>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        contentOffset={{ x: startIndex * width, y: 0 }}
        onLayout={() => {
          if (placed.current) return;
          placed.current = true;
          if (startIndex > 0) pager.current?.scrollTo({ x: startIndex * width, animated: false });
        }}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        style={{ height: pageHeight }}
      >
        {tabs.map((t) => {
          const state = byTab[t.key];
          return (
            <View key={t.key} style={{ width, height: pageHeight }} accessibilityLabel={t.label}>
              <FlatList
                data={state?.people ?? []}
                keyExtractor={(p) => p.id}
                onEndReachedThreshold={0.5}
                onEndReached={() => {
                  if (state?.nextCursor && !state.loading) void load(t.key, state.nextCursor);
                }}
                renderItem={({ item }) => {
                  const name = personName(item.displayName, item.username);
                  return (
                    <Pressable
                      onPress={() => {
                        onClose();
                        router.push(`/profile/${item.username}`);
                      }}
                      accessibilityRole="link"
                      accessibilityLabel={name}
                      style={({ pressed }) => ({
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 12,
                        minHeight: 56,
                        paddingHorizontal: SPACE.screen,
                        backgroundColor: pressed ? c.sand : "transparent",
                      })}
                    >
                      <Avatar uri={item.avatarUrl} name={name} size={36} />
                      <Txt variant="uiStrong" numberOfLines={1} style={{ flex: 1 }}>
                        {name}
                      </Txt>
                    </Pressable>
                  );
                }}
                ListFooterComponent={
                  !state || state.loading ? (
                    <View style={{ padding: 24 }}>
                      <ActivityIndicator color={c.pencil} />
                    </View>
                  ) : state.error ? (
                    <Txt
                      variant="meta"
                      style={{ textAlign: "center", padding: 24 }}
                      onPress={() => load(t.key, state.nextCursor)}
                      accessibilityRole="button"
                    >
                      Couldn&apos;t load this. Tap to try again.
                    </Txt>
                  ) : state.people.length === 0 ? (
                    <Txt variant="meta" style={{ textAlign: "center", padding: 24 }}>
                      {t.key === COMMENTS_TAB ? "No comments yet." : "No one yet."}
                    </Txt>
                  ) : undefined
                }
              />
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

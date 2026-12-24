import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { friendlyError } from "@/api/http";
import { storiesApi, type StoryListItem } from "@/api/stories";
import { TopBar } from "@/components/TopBar";
import { Card, Chip, ChipRow, EmptyState, ErrorNote, Loading, Screen, Txt } from "@/components/ui";
import { useEntitlements } from "@/hooks/useEntitlements";
import { canUse } from "@/lib/entitlements";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";
import { PLUS_COMING_SOON } from "@ostracon/shared/plus-perks";
import { STORY_STATS_COPY, chapterBar, completionLabel, statLabel, type StoryStats } from "@ostracon/shared/story-stats";
import { chapterTitle } from "@ostracon/shared/story-rules";

/**
 * Story stats (Ostracon+, the web's /profile/analytics): readers, follows
 * and completion for one of your stories, then readers per chapter. Only
 * ever yours, never who, and never a number under 5: the server sends none.
 * `?story=` opens on that story.
 */
export default function StoryStatsScreen() {
  const entitlements = useEntitlements();
  return (
    <Screen>
      <TopBar back title={STORY_STATS_COPY.title} search={false} />
      {!entitlements.loaded ? <Loading /> : canUse(entitlements, "stats") ? <Stats /> : <EmptyState title={PLUS_COMING_SOON} />}
    </Screen>
  );
}

function Stats() {
  const c = useColors();
  const { story: asked } = useLocalSearchParams<{ story?: string }>();
  const { api } = useSession();
  const [stories, setStories] = useState<StoryListItem[] | null>(null);
  const [picked, setPicked] = useState<string | null>(asked ?? null);
  /** The numbers, and which story they're for. */
  const [stats, setStats] = useState<{ id: string; value: StoryStats } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const mine = (await storiesApi.mine(api)).stories.filter((s) => s.chapterCount > 0);
      setStories(mine);
      const story = mine.find((s) => s.id === picked) ?? mine[0];
      if (story) setStats({ id: story.id, value: await storiesApi.stats(api, story.id) });
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [api, picked]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!stories) return error ? <ErrorNote message={error} onRetry={() => void load()} /> : <Loading />;
  const story = stories.find((s) => s.id === picked) ?? stories[0];
  const shown = story && stats?.id === story.id ? stats.value : null;

  return (
    <ScrollView
      contentContainerStyle={{ paddingVertical: 16, gap: 18, paddingBottom: 48 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={c.pencil}
          onRefresh={() => {
            setRefreshing(true);
            void load().finally(() => setRefreshing(false));
          }}
        />
      }
    >
      <Txt variant="meta" style={{ paddingHorizontal: SPACE.screen }}>
        {STORY_STATS_COPY.private} {STORY_STATS_COPY.small}
      </Txt>
      {!story ? <EmptyState title={STORY_STATS_COPY.noStories} /> : null}
      {stories.length > 1 ? (
        <ChipRow>
          {stories.map((s) => (
            <Chip key={s.id} label={s.title} selected={s.id === story.id} onPress={() => setPicked(s.id)} />
          ))}
        </ChipRow>
      ) : null}
      {story ? (
        <View style={{ paddingHorizontal: SPACE.screen, gap: 14 }}>
          <Txt variant="heading" accessibilityRole="link" onPress={() => router.push(`/story/${story.id}`)}>
            {story.title}
          </Txt>
          {error ? (
            <ErrorNote message={error} onRetry={() => void load()} />
          ) : !shown ? (
            <Loading />
          ) : (
            <>
              <Figure label={STORY_STATS_COPY.readers} value={statLabel(shown.readers)} />
              <Figure label={STORY_STATS_COPY.followers} value={statLabel(shown.followers)} />
              <Figure label={STORY_STATS_COPY.completion} value={completionLabel(shown)} />
              <Card style={{ gap: 12 }}>
                <Txt variant="uiStrong" accessibilityRole="header">
                  {STORY_STATS_COPY.chapters}
                </Txt>
                {shown.chapters.length === 0 ? <Txt variant="meta">{STORY_STATS_COPY.noChapters}</Txt> : null}
                {shown.chapters.map((x) => {
                  const title = `${x.number}. ${chapterTitle(x.title, x.number)}`;
                  return (
                    <View key={x.id} accessible accessibilityLabel={`${title}: ${statLabel(x.readers)}`} style={{ gap: 6 }}>
                      <View style={{ flexDirection: "row", gap: 12 }}>
                        <Txt style={{ flex: 1 }} numberOfLines={1}>
                          {title}
                        </Txt>
                        <Txt tone="pencil" style={{ fontVariant: ["tabular-nums"] }}>
                          {statLabel(x.readers)}
                        </Txt>
                      </View>
                      <View style={{ height: 8, borderRadius: RADII.pill, backgroundColor: c.sand, overflow: "hidden" }}>
                        <View style={{ height: 8, borderRadius: RADII.pill, backgroundColor: c.coral, width: `${chapterBar(shown, x.readers)}%` }} />
                      </View>
                    </View>
                  );
                })}
              </Card>
            </>
          )}
        </View>
      ) : null}
    </ScrollView>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <Card style={{ gap: 4 }}>
      <View accessible accessibilityLabel={`${label}: ${value}`} style={{ gap: 4 }}>
        <Txt variant="small" tone="pencil">
          {label}
        </Txt>
        <Txt style={{ fontFamily: FONTS.serifMedium, fontSize: 24, lineHeight: 30, fontVariant: ["tabular-nums"] }}>{value}</Txt>
      </View>
    </Card>
  );
}

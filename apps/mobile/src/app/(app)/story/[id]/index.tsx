import { TappableImage } from "@/components/ImageViewer";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { friendlyError } from "@/api/http";
import { storiesApi, type StoryDetail } from "@/api/stories";
import { NameBadges } from "@/components/Badges";
import { FollowStoryButton } from "@/components/FollowStoryButton";
import { IconChartBar, IconCheck, IconPencil } from "@/components/icons";
import { Tag } from "@/components/PostBits";
import { TopBar } from "@/components/TopBar";
import { Avatar, Button, EmptyState, ErrorNote, Icon, Loading, Screen, Txt } from "@/components/ui";
import { minutesLabel } from "@/lib/reading";
import {
  STORY_FORM_COPY,
  STORY_STATUS_LABELS,
  chapterRowMeta,
  chapterTitle,
  isStoryStatus,
  resumeLabel,
  storyStatsLabel,
} from "@ostracon/shared/story-rules";
import { STORY_STATS_COPY, countOrNull } from "@ostracon/shared/story-stats";
import { useEntitlements } from "@/hooks/useEntitlements";
import { canUse } from "@/lib/entitlements";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";
import { personName } from "@ostracon/shared/display-name";

/**
 * A story's contents page (StoryContents.dc.html, as the web's
 * apps/web/src/app/(private)/story/[id]/page.tsx): the cover,
 * status and chips, title, author (with badges), blurb,
 * stats, Continue and Follow, then the chapters with your read markers.
 */
export default function StoryContents() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useSession();
  const hasStats = canUse(useEntitlements(), "stats");
  const [data, setData] = useState<StoryDetail | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [following, setFollowing] = useState(false);
  const [followers, setFollowers] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await storiesApi.get(api, id);
      setData(d);
      setFollowing(d.following);
      setFollowers(d.followerCount);
      setState("ready");
    } catch (e) {
      if ((e as { status?: number }).status === 404) setState("missing");
      else {
        setError(friendlyError(e));
        setState("error");
      }
    }
  }, [api, id]);

  // Reload on focus: coming back from the reader updates "Continue" and ticks.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (state === "loading") {
    return (
      <Screen>
        <TopBar back title="Story" search={false} />
        <Loading />
      </Screen>
    );
  }
  if (state !== "ready" || !data) {
    return (
      <Screen>
        <TopBar back title="Story" search={false} />
        {state === "error" ? (
          <ErrorNote message={error ?? "Couldn't load this story."} onRetry={load} />
        ) : (
          <EmptyState title="This story isn't available" body="It may have been deleted, or it's not visible to you." />
        )}
      </Screen>
    );
  }

  const { story, author, chapters, resume } = data;
  const status = isStoryStatus(story.status) ? STORY_STATUS_LABELS[story.status] : story.status;
  const readIds = new Set(data.progress.readChapterIds);
  const resumeText = resumeLabel(resume);
  const liveCount = chapters.filter((ch) => ch.number !== null).length;
  // "Reading": where Continue goes, once they've started.
  const readingId = resume?.started ? resume.chapterId : null;
  const authorName = personName(author.displayName, author.username);

  return (
    <Screen>
      <TopBar back title={story.title} search={false} />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        {/* Cover. */}
        <View style={{ height: 300, backgroundColor: c.sand }}>
          {story.coverUrl ? (
            <TappableImage
              uri={story.coverUrl}
              alt={story.coverAlt}
              label={`Cover of ${story.title}`}
              style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
            />
          ) : (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
              <View style={{ width: 150, height: 216, borderRadius: RADII.cover, backgroundColor: c.sheet, borderWidth: 1, borderColor: c.rule, padding: 14, justifyContent: "flex-end", gap: 6 }}>
                <Txt style={{ fontFamily: FONTS.serifMedium, fontSize: 18, lineHeight: 22 }} numberOfLines={6}>
                  {story.title}
                </Txt>
                <Txt variant="meta" numberOfLines={1}>
                  {authorName}
                </Txt>
              </View>
            </View>
          )}
        </View>

        {/* Details */}
        <View style={{ paddingHorizontal: SPACE.screen, paddingTop: 18, paddingBottom: 18, gap: 10 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <Tag label={status.toUpperCase()} solid accessibilityLabel={status} />
            {story.isNsfw ? <Tag label="NSFW" solid /> : null}
            {story.contentWarning ? (
              <Tag label={`CW · ${story.contentWarning}`} accessibilityLabel={`Content warning: ${story.contentWarning}`} />
            ) : null}
          </View>
          <Txt variant="title" accessibilityRole="header">
            {story.title}
          </Txt>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <Pressable
              onPress={() => router.push(`/profile/${author.username}`)}
              style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 32 }}
              accessibilityRole="link"
            >
              <Avatar uri={author.avatarUrl} name={author.username} size={22} />
              <Txt variant="uiStrong">{authorName}</Txt>
              <NameBadges supporter={author.supporter} colour={author.profileColour} verified={author.verified} />
            </Pressable>
            {data.community ? (
              <Txt variant="ui" tone="pencil">
                in{" "}
                <Txt variant="ui" onPress={() => router.push(`/community/${data.community!.name}`)} accessibilityRole="link">
                  {data.community.displayName || data.community.name}
                </Txt>
              </Txt>
            ) : null}
          </View>
          {story.blurb ? (
            <Txt variant="body" style={{ fontSize: 17, lineHeight: 26 }}>
              {story.blurb}
            </Txt>
          ) : null}
          <Txt variant="meta">{storyStatsLabel(liveCount, story.reads, followers)}</Txt>

          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", paddingTop: 4 }}>
            {resume && resumeText ? (
              <Button
                label={resumeText}
                kind="primary"
                size="lg"
                style={{ flexGrow: 1, minWidth: 192 }}
                onPress={() => router.push(`/story/${id}/${resume.chapterId}?at=${resume.position}`)}
              />
            ) : null}
            {data.isOwner ? (
              // As the website: the author's way in to details, cover and chapters (F.27).
              <Button label={STORY_FORM_COPY.editStory} kind="secondary" size="lg" icon={IconPencil} onPress={() => router.push(`/story/${id}/edit`)} />
            ) : null}
            {data.isOwner && hasStats ? (
              <Button label={STORY_STATS_COPY.title} kind="secondary" size="lg" icon={IconChartBar} onPress={() => router.push(`/story-stats?story=${id}`)} />
            ) : null}
            {data.isOwner ? null : (
              <FollowStoryButton
                storyId={id}
                initialFollowing={following}
                onChange={(next) => {
                  setFollowing(next);
                  // Under 5 isn't known (G.2), so there's nothing to count from.
                  setFollowers((n) => (n === null ? null : countOrNull(n + (next ? 1 : -1))));
                }}
              />
            )}
          </View>
        </View>

        {/* Contents */}
        <View style={{ paddingHorizontal: SPACE.screen }}>
          <Txt variant="label" style={{ marginBottom: 6, marginHorizontal: 4 }}>
            Contents
          </Txt>
          {chapters.length === 0 ? (
            <Txt variant="meta" style={{ paddingVertical: 16, marginHorizontal: 4 }}>
              {data.isOwner ? "No chapters yet. Add the first from Edit story." : "No chapters yet."}
            </Txt>
          ) : (
            chapters.map((ch) => {
              const live = ch.number !== null;
              const read = readIds.has(ch.id) || ch.read;
              const reading = ch.id === readingId && !read;
              const title = chapterTitle(ch.title, ch.number);
              const meta = chapterRowMeta({
                live,
                isRemoved: ch.isRemoved,
                isDraft: ch.isDraft,
                isArchived: ch.isArchived,
                publishedAt: ch.publishedAt,
                readTime: minutesLabel(ch.minutesToRead),
              });
              return (
                <Pressable
                  key={ch.id}
                  disabled={!live && !data.isOwner}
                  onPress={() => (live ? router.push(`/story/${id}/${ch.id}`) : router.push(`/post/${ch.id}`))}
                  accessibilityRole="button"
                  accessibilityLabel={`${live ? `Chapter ${ch.number}: ` : ""}${title}${meta ? `, ${meta}` : ""}${read ? ", read" : ""}${reading ? ", reading" : ""}`}
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    minHeight: 56,
                    paddingHorizontal: 6,
                    paddingVertical: 8,
                    borderBottomWidth: 1,
                    borderBottomColor: c.rule,
                    backgroundColor: pressed ? c.sand : "transparent",
                  })}
                >
                  <Txt tone="pencil" style={{ width: 28, fontFamily: FONTS.serifMedium, fontSize: 17, fontVariant: ["tabular-nums"] }}>
                    {ch.number ?? "–"}
                  </Txt>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt variant="uiStrong" tone={read ? "pencil" : "ink"} numberOfLines={1}>
                      {title}
                    </Txt>
                    {meta ? <Txt variant="meta">{meta}</Txt> : null}
                  </View>
                  {read ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <Icon icon={IconCheck} size={14} tone="pencil" />
                      <Txt variant="meta" style={{ fontFamily: FONTS.sansSemibold, fontSize: 12 }}>
                        Read
                      </Txt>
                    </View>
                  ) : reading ? (
                    <Txt variant="meta" tone="coral" style={{ fontFamily: FONTS.sansSemibold, fontSize: 12 }}>
                      Reading
                    </Txt>
                  ) : null}
                </Pressable>
              );
            })
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}

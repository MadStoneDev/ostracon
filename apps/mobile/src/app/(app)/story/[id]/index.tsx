import { TappableImage } from "@/components/ImageViewer";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { friendlyError } from "@/api/http";
import { storiesApi, type StoryDetail } from "@/api/stories";
import { IconBookmark, IconBookmarkFilled, IconCheck, IconPencil } from "@/components/icons";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { Avatar, Button, Card, Divider, EmptyState, ErrorNote, Icon, Loading, Screen, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { chapterLabel, minutesLabel, resumeLabel } from "@/lib/reading";
import { STORY_STATUS_LABELS, isStoryStatus } from "@ostracon/shared/story-rules";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";
import { personName } from "@ostracon/shared/display-name";

/** A story's contents page: cover, blurb, follow, start/continue, chapters. */
export default function StoryContents() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useSession();
  const toast = useToast();
  const [data, setData] = useState<StoryDetail | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [following, setFollowing] = useState(false);
  const [followers, setFollowers] = useState(0);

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

  async function toggleFollow() {
    if (!data) return;
    haptics.selection();
    const next = !following;
    setFollowing(next);
    setFollowers((n) => n + (next ? 1 : -1));
    try {
      await (next ? storiesApi.follow(api, id) : storiesApi.unfollow(api, id));
      toast(next ? "Following: you'll hear about new chapters" : "Unfollowed");
    } catch (e) {
      setFollowing(!next);
      setFollowers((n) => n + (next ? -1 : 1));
      toast(friendlyError(e));
    }
  }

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

  return (
    <Screen>
      <TopBar back title={story.title} search={false} />
      <ScrollView contentContainerStyle={{ padding: SPACE.screen, gap: 18, paddingBottom: 40 }}>
        <View style={{ flexDirection: "row", gap: 16 }}>
          {story.coverUrl ? (
            <TappableImage
              uri={story.coverUrl}
              alt={story.coverAlt}
              label={`Cover of ${story.title}`}
              style={{ width: 108, height: 156, borderRadius: RADII.cover, backgroundColor: c.sand, overflow: "hidden" }}
            />
          ) : (
            <View style={{ width: 108, height: 156, borderRadius: RADII.cover, backgroundColor: c.sand, padding: 10, justifyContent: "flex-end" }}>
              <Txt style={{ fontFamily: FONTS.serifMedium, fontSize: 15 }} numberOfLines={5}>
                {story.title}
              </Txt>
            </View>
          )}
          <View style={{ flex: 1, gap: 8 }}>
            <Txt variant="title" accessibilityRole="header">
              {story.title}
            </Txt>
            <Pressable onPress={() => router.push(`/profile/${author.username}`)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }} accessibilityRole="link">
              <Avatar uri={author.avatarUrl} name={author.username} size={24} />
              <Txt variant="small">{personName(author.displayName, author.username)}</Txt>
            </Pressable>
            <Txt variant="meta">
              {status} · {data.chapters.filter((ch) => ch.number !== null).length} chapters · {story.reads} reads · {followers}{" "}
              {followers === 1 ? "follower" : "followers"}
            </Txt>
            {data.community ? (
              <Txt variant="meta" tone="coral" onPress={() => router.push(`/community/${data.community!.name}`)}>
                in {data.community.name}
              </Txt>
            ) : null}
          </View>
        </View>

        {story.contentWarning ? (
          <View style={{ backgroundColor: c.sand, borderRadius: RADII.input, padding: 12 }}>
            <Txt variant="small">Content warning: {story.contentWarning}</Txt>
          </View>
        ) : null}
        {story.blurb ? <Txt variant="body">{story.blurb}</Txt> : null}

        <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
          {resume && resumeText ? (
            <Button
              label={resumeText}
              kind="coral"
              size="lg"
              onPress={() => router.push(`/story/${id}/${resume.chapterId}?at=${resume.position}`)}
            />
          ) : null}
          {data.isOwner ? (
            <Button label="Add a chapter" kind="secondary" size="lg" icon={IconPencil} onPress={() => router.push(`/write?story=${id}`)} />
          ) : (
            <Button
              label={following ? "Following" : "Follow story"}
              kind="secondary"
              size="lg"
              icon={following ? IconBookmarkFilled : IconBookmark}
              accessibilityLabel={following ? "Following this story. Tap to unfollow" : "Follow this story for new chapters"}
              onPress={toggleFollow}
            />
          )}
        </View>

        <Txt variant="label">Contents</Txt>
        <Card style={{ padding: 0, overflow: "hidden" }}>
          {chapters.length === 0 ? (
            <Txt variant="meta" style={{ padding: 16 }}>
              No chapters yet.
            </Txt>
          ) : (
            chapters.map((ch, i) => {
              const live = ch.number !== null;
              const read = readIds.has(ch.id) || ch.read;
              const current = resume?.chapterId === ch.id && resume.started;
              return (
                <View key={ch.id}>
                  {i > 0 ? <Divider inset={16} /> : null}
                  <Pressable
                    disabled={!live && !data.isOwner}
                    onPress={() => (live ? router.push(`/story/${id}/${ch.id}`) : router.push(`/post/${ch.id}`))}
                    accessibilityRole="button"
                    accessibilityLabel={`${chapterLabel(ch)}${read ? ", read" : ""}${current ? ", where you left off" : ""}`}
                    style={({ pressed }) => ({
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                      paddingHorizontal: 16,
                      paddingVertical: 14,
                      minHeight: 56,
                      backgroundColor: pressed ? c.sand : current ? c.coralTint : "transparent",
                    })}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Txt variant="ui" tone={live ? "ink" : "pencil"} style={{ fontFamily: FONTS.serifMedium, fontSize: 17 }}>
                        {chapterLabel(ch)}
                      </Txt>
                      <Txt variant="meta">
                        {[minutesLabel(ch.minutesToRead), current ? "Where you left off" : null].filter(Boolean).join(" · ")}
                      </Txt>
                    </View>
                    {read ? <Icon icon={IconCheck} size={18} tone="pencil" /> : null}
                  </Pressable>
                </View>
              );
            })
          )}
        </Card>
      </ScrollView>
    </Screen>
  );
}

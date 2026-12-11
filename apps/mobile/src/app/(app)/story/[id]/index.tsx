import { TappableImage } from "@/components/ImageViewer";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { friendlyError } from "@/api/http";
import { storiesApi, type StoryDetail } from "@/api/stories";
import { NameBadges } from "@/components/Badges";
import { FollowStoryButton } from "@/components/FollowStoryButton";
import { IconArrowLeft, IconCheck, IconPencil, IconPhoto } from "@/components/icons";
import { StoryCoverField, coverBody, type CoverValue } from "@/components/StoryCoverField";
import { useToast } from "@/components/toast";
import { Tag } from "@/components/PostBits";
import { TopBar } from "@/components/TopBar";
import { Avatar, Button, EmptyState, ErrorNote, Icon, Loading, PressScale, Screen, Sheet, Txt } from "@/components/ui";
import { minutesLabel } from "@/lib/reading";
import {
  STORY_STATUS_LABELS,
  chapterRowMeta,
  chapterTitle,
  isStoryStatus,
  resumeLabel,
  storyStatsLabel,
} from "@ostracon/shared/story-rules";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";
import { personName } from "@ostracon/shared/display-name";

/**
 * A story's contents page (StoryContents.dc.html, as the web's
 * apps/web/src/app/(private)/story/[id]/page.tsx): the cover with the back
 * button over it, status and chips, title, author (with badges), blurb,
 * stats, Continue and Follow, then the chapters with your read markers.
 */
export default function StoryContents() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useSession();
  const [data, setData] = useState<StoryDetail | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [following, setFollowing] = useState(false);
  const [followers, setFollowers] = useState(0);
  const [coverOpen, setCoverOpen] = useState(false);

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
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        {/* Cover, with the way back over it. */}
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
          <PressScale
            onPress={() => (router.canGoBack() ? router.back() : router.replace(`/profile/${author.username}`))}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={{ position: "absolute", top: 12, left: 12, width: 44, height: 44, borderRadius: 22, backgroundColor: c.sheet, alignItems: "center", justifyContent: "center", opacity: 0.92 }}
          >
            <Icon icon={IconArrowLeft} size={20} />
          </PressScale>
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
              <NameBadges supporter={author.supporter} verified={author.verified} />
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
              <>
                <Button label="Add a chapter" kind="secondary" size="lg" icon={IconPencil} onPress={() => router.push(`/write?story=${id}`)} />
                <Button
                  label={story.coverUrl ? "Change cover" : "Add cover"}
                  kind="secondary"
                  size="lg"
                  icon={IconPhoto}
                  onPress={() => setCoverOpen(true)}
                />
              </>
            ) : (
              <FollowStoryButton
                storyId={id}
                initialFollowing={following}
                onChange={(next) => {
                  setFollowing(next);
                  setFollowers((n) => Math.max(0, n + (next ? 1 : -1)));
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
              No chapters yet.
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
      {data?.isOwner ? (
        <CoverSheet
          open={coverOpen}
          storyId={id}
          initial={{ url: data.story.coverUrl, alt: data.story.coverAlt ?? "" }}
          onClose={() => setCoverOpen(false)}
          onSaved={() => {
            setCoverOpen(false);
            load();
          }}
        />
      ) : null}
    </Screen>
  );
}

/** Your story's cover and its alt text (PATCH /api/stories/:id), as the website's story form. */
function CoverSheet({
  open,
  storyId,
  initial,
  onClose,
  onSaved,
}: {
  open: boolean;
  storyId: string;
  initial: CoverValue;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { api } = useSession();
  const toast = useToast();
  const [value, setValue] = useState<CoverValue>(initial);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  // Start from the saved cover each time the sheet opens.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setValue(initial);
      setError(null);
    }
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await storiesApi.update(api, storyId, coverBody(value));
      toast("Cover saved");
      onSaved();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Cover">
      <View style={{ padding: SPACE.screen, gap: 14 }}>
        <StoryCoverField value={value} onChange={setValue} onBusy={setUploading} />
        {error ? (
          <Txt variant="small" tone="danger" accessibilityRole="alert">
            {error}
          </Txt>
        ) : null}
        <Button label="Save" full loading={saving} disabled={uploading} onPress={save} />
      </View>
    </Sheet>
  );
}

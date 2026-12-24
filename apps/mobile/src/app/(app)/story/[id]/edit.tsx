import { goToTab } from "@/lib/nav";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, View } from "react-native";
import { friendlyError } from "@/api/http";
import { postsApi } from "@/api/posts";
import { storiesApi, type Chapter, type StoryDetail } from "@/api/stories";
import { IconArrowDown, IconArrowUp, IconPencil, IconPlus, IconTrash } from "@/components/icons";
import { KeyboardScroll } from "@/components/Keyboard";
import { StoryForm } from "@/components/StoryForm";
import { useToast } from "@/components/toast";
import { TopBar } from "@/components/TopBar";
import { Button, Card, Divider, EmptyState, ErrorNote, IconButton, Loading, Screen, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useSession } from "@/state/accounts";
import { FONTS, SPACE } from "@/theme/tokens";
import { removePostEverywhere } from "@ostracon/shared/view-cache";
import { viewCache } from "@/state/cache";
import {
  DELETE_CHAPTER_CONFIRM,
  STORY_FORM_COPY,
  chapterTitle,
  deleteStoryConfirm,
  isStoryStatus,
  managedChapterState,
  moveItem,
} from "@ostracon/shared/story-rules";

/** A chapter in the author's list; `live` is whether readers can see it (they number those). */
type Managed = Chapter & { live: boolean };

/**
 * Edit story (the website's /story/:id/edit, F.27): the story's details
 * (cover, title, blurb, status, warning, NSFW, community), then its
 * chapters: move one up or down (saved straight away), edit it in Write,
 * delete it, add a chapter, or delete the whole story. Only the author gets
 * here (the contents page's Edit story).
 */
export default function EditStory() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, userId } = useSession();
  const toast = useToast();
  const [data, setData] = useState<StoryDetail | null>(null);
  const [chapters, setChapters] = useState<Managed[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await storiesApi.get(api, id);
      if (!d.isOwner) {
        setState("missing");
        return;
      }
      setData(d);
      setChapters(d.chapters.map((ch) => ({ ...ch, live: ch.number !== null })));
      setState("ready");
    } catch (e) {
      if ((e as { status?: number }).status === 404) setState("missing");
      else {
        setError(friendlyError(e));
        setState("error");
      }
    }
  }, [api, id]);

  // Coming back from Write (an edited or new chapter): read the list again.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function move(from: number, to: number) {
    const next = moveItem(chapters, from, to);
    if (next === chapters) return;
    const before = chapters;
    haptics.selection();
    setChapters(next);
    setSaving(true);
    setListError(null);
    try {
      await storiesApi.reorder(
        api,
        id,
        next.map((c) => c.id),
      );
    } catch (e) {
      setChapters(before);
      setListError(friendlyError(e) || STORY_FORM_COPY.orderFailed);
    } finally {
      setSaving(false);
    }
  }

  function deleteChapter(ch: Managed) {
    Alert.alert(DELETE_CHAPTER_CONFIRM.title, DELETE_CHAPTER_CONFIRM.body, [
      { text: "Cancel", style: "cancel" },
      {
        text: DELETE_CHAPTER_CONFIRM.confirm,
        style: "destructive",
        onPress: () =>
          postsApi
            .remove(api, ch.id)
            .then(() => {
              setChapters((list) => list.filter((c) => c.id !== ch.id));
              removePostEverywhere(viewCache, userId, ch.id);
              toast(DELETE_CHAPTER_CONFIRM.done);
            })
            .catch((e) => setListError(friendlyError(e))),
      },
    ]);
  }

  function deleteStory() {
    if (!data) return;
    const confirm = deleteStoryConfirm(data.story.title, chapters.length);
    Alert.alert(confirm.title, confirm.body, [
      { text: "Cancel", style: "cancel" },
      {
        text: confirm.confirm,
        style: "destructive",
        onPress: () =>
          storiesApi
            .remove(api, id)
            .then(() => {
              for (const ch of chapters) removePostEverywhere(viewCache, userId, ch.id);
              toast("Story deleted");
              goToTab("/me");
            })
            .catch((e) => setListError(friendlyError(e))),
      },
    ]);
  }

  if (state !== "ready" || !data) {
    return (
      <Screen>
        <TopBar back title={STORY_FORM_COPY.editTitle} search={false} notifications={false} />
        {state === "loading" ? (
          <Loading />
        ) : state === "error" ? (
          <ErrorNote message={error ?? "Couldn't load this story."} onRetry={load} />
        ) : (
          <EmptyState title="This story isn't available" body="Only its author can edit it." />
        )}
      </Screen>
    );
  }

  const s = data.story;
  // Reader numbers: live chapters only, in the current order (as the web).
  let n = 0;
  const numbers = new Map<string, number>();
  for (const c of chapters) if (c.live) numbers.set(c.id, ++n);

  return (
    <Screen>
      <TopBar back title={STORY_FORM_COPY.editTitle} search={false} notifications={false} />
      <KeyboardScroll contentContainerStyle={{ padding: SPACE.screen, gap: 24, paddingBottom: 48 }}>
        <StoryForm
          storyId={s.id}
          initial={{
            title: s.title,
            blurb: s.blurb,
            coverUrl: s.coverUrl,
            coverAlt: s.coverAlt ?? null,
            status: isStoryStatus(s.status) ? s.status : "ongoing",
            isNsfw: s.isNsfw,
            contentWarning: s.contentWarning,
            communityId: s.communityId,
          }}
          onSaved={load}
        />

        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <Txt variant="heading" accessibilityRole="header" style={{ fontFamily: FONTS.serifSemibold }}>
              {STORY_FORM_COPY.chapters}
            </Txt>
            <Button label={STORY_FORM_COPY.addChapter} icon={IconPlus} kind="coral" size="sm" onPress={() => router.push(`/write?story=${s.id}`)} />
          </View>
          {chapters.length === 0 ? (
            <Txt variant="small" tone="pencil">
              {STORY_FORM_COPY.noChapters}
            </Txt>
          ) : (
            <>
              <Txt variant="meta" accessibilityLiveRegion="polite">
                {saving ? STORY_FORM_COPY.savingOrder : STORY_FORM_COPY.reorderHint}
              </Txt>
              <Card style={{ padding: 0, overflow: "hidden" }}>
                {chapters.map((c, i) => (
                  <View key={c.id}>
                    {i > 0 ? <Divider /> : null}
                    <ChapterRow
                      chapter={c}
                      number={numbers.get(c.id) ?? null}
                      first={i === 0}
                      last={i === chapters.length - 1}
                      disabled={saving}
                      onUp={() => move(i, i - 1)}
                      onDown={() => move(i, i + 1)}
                      onEdit={() => router.push(c.isDraft ? `/write?draft=${c.id}` : `/write?edit=${c.id}`)}
                      onDelete={() => deleteChapter(c)}
                    />
                  </View>
                ))}
              </Card>
            </>
          )}
          {listError ? (
            <Txt variant="small" tone="danger" accessibilityRole="alert">
              {listError}
            </Txt>
          ) : null}
        </View>

        <Divider />
        <Button label={STORY_FORM_COPY.deleteStory} kind="danger" onPress={deleteStory} />
      </KeyboardScroll>
    </Screen>
  );
}

function ChapterRow({
  chapter,
  number,
  first,
  last,
  disabled,
  onUp,
  onDown,
  onEdit,
  onDelete,
}: {
  chapter: Managed;
  number: number | null;
  first: boolean;
  last: boolean;
  disabled: boolean;
  onUp: () => void;
  onDown: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const name = chapterTitle(chapter.title, null);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 12, paddingRight: 4, paddingVertical: 6 }}>
      <Txt tone="pencil" style={{ width: 28, textAlign: "center", fontFamily: FONTS.sansSemibold, fontVariant: ["tabular-nums"] }}>
        {number ?? "–"}
      </Txt>
      <View style={{ flex: 1, gap: 2, paddingHorizontal: 4 }}>
        <Txt variant="uiStrong" numberOfLines={1}>
          {name}
        </Txt>
        <Txt variant="meta" numberOfLines={1}>
          {managedChapterState(chapter)}
        </Txt>
      </View>
      <IconButton icon={IconArrowUp} label={`Move "${name}" up`} size={18} disabled={first || disabled} onPress={onUp} />
      <IconButton icon={IconArrowDown} label={`Move "${name}" down`} size={18} disabled={last || disabled} onPress={onDown} />
      {!chapter.isRemoved ? (
        <>
          {/* Archived (its community was deleted): it can only be deleted. */}
          {chapter.isArchived ? null : <IconButton icon={IconPencil} label={`Edit "${name}"`} size={18} onPress={onEdit} />}
          <IconButton icon={IconTrash} label={`Delete "${name}"`} size={18} tone="pencil" onPress={onDelete} />
        </>
      ) : null}
    </View>
  );
}

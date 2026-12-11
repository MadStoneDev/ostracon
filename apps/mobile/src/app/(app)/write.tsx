import { router, useLocalSearchParams, useNavigation, usePreventRemove } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { friendlyError } from "@/api/http";
import { postsApi } from "@/api/posts";
import { storiesApi, type StoryListItem } from "@/api/stories";
import { CrisisPanel } from "@/components/CrisisPanel";
import { KeyboardScroll } from "@/components/Keyboard";
import { IconCalendarTime, IconChevronRight, IconX } from "@/components/icons";
import { PostingAsChip } from "@/components/PostingAsChip";
import { MentionSuggestions, useMentions } from "@/components/MentionSuggestions";
import { useToast } from "@/components/toast";
import {
  Button,
  Chip,
  Divider,
  Field,
  Icon,
  IconButton,
  Row,
  Screen,
  Section,
  SendButton,
  Sheet,
  ToggleRow,
  Txt,
} from "@/components/ui";
import {
  EMPTY_DRAFT,
  VISIBILITY_OPTIONS,
  buildDraftCreate,
  buildDraftUpdate,
  buildPostEdit,
  buildRequest,
  draftFromPost,
  draftFromServer,
  canBeAnonymous,
  checkDraft,
  parseTags,
  repostsPossible,
  schedulePresets,
  withAnonymous,
  withMode,
  type Draft,
  type EditablePost,
  type Visibility,
} from "@/lib/compose";
import { useEntitlements } from "@/hooks/useEntitlements";
import { canUse } from "@/lib/entitlements";
import { haptics } from "@/lib/haptics";
import { postAsLabel } from "@ostracon/shared/posting-as";
import { DELETE_POST_CONFIRM, MAX_CONTENT_WARNING_LENGTH, WRITE_OPTION_HINTS } from "@ostracon/shared/post-rules";
import { patchPostEverywhere, postKey, removePostEverywhere } from "@ostracon/shared/view-cache";
import { viewCache } from "@/state/cache";
import { WRITE_MODES, WRITE_MODE_LABELS, type WriteMode } from "@ostracon/shared/story-rules";
import { wordCount } from "@ostracon/shared/reading";
import type { DraftDetail } from "@ostracon/shared/profile-tabs";
import { StoryCoverField, coverBody, type CoverValue } from "@/components/StoryCoverField";
import { useSession } from "@/state/accounts";
import { loadPosts, type FeedPost } from "@/api/posts";
import { quoteCardText } from "@/lib/post-view";
import { useViewerSettings } from "@/hooks/useViewer";
import { draftStore } from "@/state/draft";
import { useColors } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";
import { closeScreen } from "@/lib/nav";
import { htmlToPlainText } from "@ostracon/shared/search";
import { useSwipeDown } from "@/components/useSwipeDown";

type Community = { id: string; name: string; display_name: string | null };

/**
 * Write: Vent, Thread or Story; anonymous, comments, content warning, NSFW,
 * who can see it, a community, tags and scheduling. Posting as the current
 * account (the chip at the top), or anonymously.
 *
 * The header (Write.dc.html): X, the Vent / Thread / Story switcher, and the
 * coral send icon, named "Post as @handle" or "Post anonymously". Closing
 * with unsaved words (X, Android's back, a swipe down) asks: Save draft,
 * Discard or Keep writing. A draft is kept on the server (your profile's
 * Drafts tab, here and on the website). `?draft=<id>` carries on with a
 * saved draft: saving updates it (tags included), posting publishes it (so
 * it leaves Drafts), and it can be deleted from here.
 */
export default function Write() {
  const c = useColors();
  const params = useLocalSearchParams<{ community?: string; story?: string; mode?: string; draft?: string; quote?: string; edit?: string; newStory?: string }>();
  // Editing one of your published posts (the post menu's Edit): PATCH in place.
  const editId = params.edit ?? null;
  const { api, supabase, userId, account } = useSession();
  const toast = useToast();
  const entitlements = useEntitlements();
  const canSchedule = canUse(entitlements, "schedule");
  const [draft, setDraftState] = useState<Draft>(() => {
    if (params.edit) return EMPTY_DRAFT;
    const saved = draftStore.get();
    // ?quote= always starts a quote of that post.
    if (saved && (!params.quote || saved.quoteOf === params.quote)) return { ...EMPTY_DRAFT, ...saved };
    const mode: WriteMode = params.story || params.newStory ? "story" : params.mode === "thread" ? "thread" : "vent";
    return {
      ...EMPTY_DRAFT,
      mode: params.quote ? "vent" : mode,
      communityId: params.community ?? null,
      storyId: params.quote ? null : (params.story ?? null),
      quoteOf: params.quote ?? null,
    };
  });
  const [tagText, setTagText] = useState(draft.tags.join(", "));
  const [communities, setCommunities] = useState<Community[]>([]);
  const [stories, setStories] = useState<StoryListItem[]>([]);
  const [threads, setThreads] = useState<string[]>([]);
  // ?newStory=1 (your profile's "New story"): open on the New story sheet.
  const [sheet, setSheet] = useState<null | "visibility" | "community" | "story" | "schedule" | "newStory">(params.newStory ? "newStory" : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [crisis, setCrisis] = useState<string | null>(null);
  // The server draft being carried on with, if any.
  const [serverDraftId, setServerDraftId] = useState<string | null>(null);
  const [loadingDraft, setLoadingDraft] = useState(!!params.draft || !!params.edit);
  const [savingDraft, setSavingDraft] = useState(false);
  // What was there to start with: closing asks only when the words changed.
  const [initial, setInitial] = useState(() => ({ text: "", title: "", tags: "" }));
  // The content warning switch; its words show while it's on.
  const [cwOn, setCwOn] = useState(!!draft.contentWarning);
  const [closeAsk, setCloseAsk] = useState(false);
  // Leaving on purpose (posted, saved, discarded): let the screen go.
  const [exit, setExit] = useState<null | (() => void)>(null);
  // Quote mode: the post being quoted, shown as a card under the text.
  const [quoted, setQuoted] = useState<FeedPost | null | "missing">(null);
  const viewer = useViewerSettings();
  const [selection, setSelection] = useState<{ start: number; end: number } | null>(null);
  const [forced, setForced] = useState<{ start: number; end: number } | undefined>(undefined);
  const suggest = useMentions(draft.text, selection);

  const setDraft = (d: Draft) => {
    setDraftState(d);
    // An edit isn't a new post: it never takes over the saved new-post words.
    if (!editId) draftStore.set(d);
  };

  // Edit: the post as it stands, tags included (read as you; it's yours).
  useEffect(() => {
    if (!editId) return;
    let live = true;
    Promise.all([
      supabase
        .from("fragments")
        .select(
          "title, content, comments_open, reactions_open, is_nsfw, is_anonymous, visibility, content_warning, community_id, series_title, story_id, allow_reposts",
        )
        .eq("id", editId)
        .maybeSingle(),
      supabase.from("fragments_tags").select("tags:tag_id (tag)").eq("fragment_id", editId),
    ])
      .then(([post, tags]) => {
        if (!live) return;
        if (!post.data) {
          setError("This post isn't available.");
          return;
        }
        const names = ((tags.data ?? []) as { tags: { tag: string } | { tag: string }[] | null }[])
          .flatMap((t) => (Array.isArray(t.tags) ? t.tags : t.tags ? [t.tags] : []))
          .map((t) => t.tag)
          .filter(Boolean);
        const loaded = draftFromPost({ ...(post.data as Omit<EditablePost, "tags">), tags: names });
        setDraftState(loaded);
        setTagText(loaded.tags.join(", "));
        setInitial({ text: loaded.text, title: loaded.title, tags: loaded.tags.join(", ") });
        setCwOn(!!loaded.contentWarning);
      })
      .catch((e) => live && setError(friendlyError(e)))
      .finally(() => live && setLoadingDraft(false));
    return () => {
      live = false;
    };
  }, [supabase, editId]);

  useEffect(() => {
    const id = params.draft;
    if (!id) return;
    let live = true;
    api
      .get<{ draft: DraftDetail }>(`/api/me/drafts/${encodeURIComponent(id)}`)
      .then((r) => {
        if (!live) return;
        const loaded = draftFromServer(r.draft);
        setDraftState(loaded);
        draftStore.set(loaded);
        setTagText(loaded.tags.join(", "));
        setInitial({ text: loaded.text, title: loaded.title, tags: loaded.tags.join(", ") });
        setCwOn(!!loaded.contentWarning);
        setServerDraftId(r.draft.id);
      })
      .catch((e) => live && setError(friendlyError(e)))
      .finally(() => live && setLoadingDraft(false));
    return () => {
      live = false;
    };
  }, [api, params.draft]);

  useEffect(() => {
    const id = draft.quoteOf;
    if (!id) return;
    let live = true;
    loadPosts(supabase, [id], userId)
      .then((list) => live && setQuoted(list[0] ?? "missing"))
      .catch(() => live && setQuoted("missing"));
    return () => {
      live = false;
    };
  }, [supabase, userId, draft.quoteOf]);

  useEffect(() => {
    supabase
      .from("community_members")
      .select("community_id, communities:community_id(id, name, display_name)")
      .eq("user_id", userId)
      .then(({ data }) => {
        const list = ((data ?? []) as { communities: unknown }[])
          .map((r) => (Array.isArray(r.communities) ? r.communities[0] : r.communities) as Community | null)
          .filter((x): x is Community => !!x);
        setCommunities(list);
      });
    storiesApi
      .mine(api)
      .then((r) => setStories(r.stories))
      .catch(() => {});
    supabase
      .from("fragments")
      .select("series_title")
      .eq("user_id", userId)
      .eq("post_type", "thread")
      .not("series_title", "is", null)
      .order("created_at", { ascending: false })
      .limit(50)
      .then(({ data }) => {
        const names = [...new Set(((data ?? []) as { series_title: string }[]).map((r) => r.series_title))];
        setThreads(names.slice(0, 8));
      });
  }, [api, supabase, userId]);

  const community = communities.find((x) => x.id === draft.communityId);
  const story = stories.find((s) => s.id === draft.storyId);
  const visibility = VISIBILITY_OPTIONS.find((v) => v.value === draft.visibility)!;
  // Scheduling is an Ostracon+ perk: hidden for everyone else, and a time
  // left in a saved draft is dropped once we know.
  const scheduled = draft.scheduledFor && (canSchedule || !entitlements.loaded) ? new Date(draft.scheduledFor) : null;
  const verb = editId ? "Save" : scheduled ? "Schedule" : "Post";
  const anonymous = draft.mode === "vent" && draft.anonymous;

  const hasWords = !!(draft.text.trim() || draft.title.trim());
  const words = wordCount(draft.text);
  const unsaved =
    !exit &&
    !crisis &&
    !loadingDraft &&
    (hasWords || !!serverDraftId || !!editId) &&
    (draft.text !== initial.text || draft.title !== initial.title || tagText !== initial.tags);

  // Leave once the state says so, so the guard below lets the screen go.
  useEffect(() => {
    if (exit) exit();
  }, [exit]);
  const leave = (go: () => void) => setExit(() => go);

  // X, Android's back button and the swipe down all ask first. Anything
  // else that takes the screen away (the PIN lock, a sign-out) goes ahead
  // at once; the words stay in the draft store.
  const navigation = useNavigation();
  usePreventRemove(unsaved, ({ data }) => {
    if (["GO_BACK", "POP", "POP_TO_TOP"].includes(data.action.type)) setCloseAsk(true);
    else leave(() => navigation.dispatch(data.action));
  });

  function close() {
    if (unsaved) {
      setCloseAsk(true);
      return;
    }
    if (!editId) draftStore.clear();
    leave(() => closeScreen());
  }

  function discard() {
    setCloseAsk(false);
    if (!editId) draftStore.clear();
    leave(() => closeScreen());
  }

  /** Edit: save the post in place, update every cached copy, and go back to it. */
  async function saveEdit(id: string, withTags: Draft) {
    const { path, body } = buildPostEdit(withTags, id);
    const res = await api.patch<{ id: string; showCrisisResources?: boolean }>(path, body);
    haptics.light();
    const [fresh] = await loadPosts(supabase, [id], userId).catch(() => [] as FeedPost[]);
    if (fresh) {
      viewCache.set(userId, postKey(id), fresh);
      patchPostEverywhere<FeedPost>(viewCache, userId, id, () => fresh);
    }
    if (res.showCrisisResources) setCrisis(id);
    else {
      toast("Saved");
      leave(() => closeScreen());
    }
  }

  function deletePost() {
    const id = editId;
    if (!id) return;
    Alert.alert(DELETE_POST_CONFIRM.title, DELETE_POST_CONFIRM.body, [
      { text: "Cancel", style: "cancel" },
      {
        text: DELETE_POST_CONFIRM.confirm,
        style: "destructive",
        onPress: () =>
          postsApi
            .remove(api, id)
            .then(() => {
              toast(DELETE_POST_CONFIRM.done);
              removePostEverywhere(viewCache, userId, id);
              leave(() => router.dismissTo("/"));
            })
            .catch((e) => setError(friendlyError(e))),
      },
    ]);
  }

  async function submit() {
    const withTags = { ...draft, tags: parseTags(tagText), scheduledFor: scheduled ? draft.scheduledFor : null };
    const check = checkDraft(withTags);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    setBusy(true);
    if (editId) {
      try {
        await saveEdit(editId, withTags);
      } catch (e) {
        setError(friendlyError(e));
      } finally {
        setBusy(false);
      }
      return;
    }
    try {
      // A saved draft is published in place (it leaves Drafts); otherwise a new post.
      const res = serverDraftId
        ? await (() => {
            const { path, body } = buildDraftUpdate(withTags, serverDraftId, false);
            return api.patch<{ id: string; showCrisisResources?: boolean }>(path, body);
          })()
        : await (() => {
            const { path, body } = buildRequest(withTags);
            return postsApi.create(api, path, body);
          })();
      haptics.light();
      draftStore.clear();
      if (scheduled) {
        toast(`Scheduled for ${scheduled.toLocaleString()}`);
        leave(() => closeScreen());
      } else if (res.showCrisisResources) {
        setCrisis(res.id);
      } else {
        leave(() => router.replace(`/post/${res.id}`));
      }
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    const withTags = { ...draft, tags: parseTags(tagText), scheduledFor: null };
    const check = checkDraft(withTags);
    if (!check.ok) {
      setCloseAsk(false);
      setError(check.error);
      return;
    }
    setError(null);
    setSavingDraft(true);
    try {
      const { path, body } = serverDraftId ? buildDraftUpdate(withTags, serverDraftId, true) : buildDraftCreate(withTags);
      const res = serverDraftId ? await api.patch<{ id: string }>(path, body) : await postsApi.create(api, path, body);
      setServerDraftId(res.id ?? serverDraftId);
      haptics.light();
      draftStore.clear();
      setCloseAsk(false);
      toast("Saved to your drafts");
      leave(() => closeScreen());
    } catch (e) {
      setCloseAsk(false);
      setError(friendlyError(e));
    } finally {
      setSavingDraft(false);
    }
  }

  function deleteDraft() {
    const id = serverDraftId;
    if (!id) return;
    Alert.alert("Delete this draft?", "It's gone for good, here and on the website.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () =>
          api
            .del(`/api/me/drafts/${id}`)
            .then(() => {
              draftStore.clear();
              toast("Draft deleted");
              leave(() => closeScreen());
            })
            .catch((e) => setError(friendlyError(e))),
      },
    ]);
  }

  // Android has no swipe-down for modal screens; iOS closes them natively.
  const swipe = useSwipeDown(crisis ? closeScreen : close, Platform.OS === "android");

  if (crisis) {
    return (
      <Screen edges={["top", "bottom"]}>
        <View {...swipe.panHandlers} style={{ flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: 8, height: 56 }}>
          <IconButton icon={IconX} label="Close" onPress={() => closeScreen()} />
        </View>
        <View style={{ padding: SPACE.screen, gap: 16, flex: 1, justifyContent: "center" }}>
          <CrisisPanel context="post" />
          <Button label="See your post" kind="secondary" onPress={() => router.replace(`/post/${crisis}`)} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={["top", "bottom"]}>
      {/* Write.dc.html: X, the switcher in the middle, the send icon. No title, no words. */}
      <View
        {...swipe.panHandlers}
        style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8, height: 60, borderBottomWidth: 1, borderBottomColor: c.rule }}
      >
        <IconButton icon={IconX} label="Close" onPress={close} />
        <View style={{ flex: 1, alignItems: "center" }}>
          {editId && draft.mode === "story" ? (
            <Txt variant="small" style={{ fontFamily: FONTS.sansMedium }}>
              {WRITE_MODE_LABELS.story}
            </Txt>
          ) : (
            <ModeSwitch
              value={draft.mode}
              modes={editId ? WRITE_MODES.filter((m) => m !== "story") : WRITE_MODES}
              onChange={(m) => setDraft(withMode(draft, m))}
            />
          )}
        </View>
        <SendButton
          label={postAsLabel(account.username, anonymous, verb)}
          ready={!!draft.text.trim() && !loadingDraft && !savingDraft}
          busy={busy}
          onPress={submit}
        />
      </View>
      <KeyboardScroll contentContainerStyle={{ padding: SPACE.screen, gap: 16 }}>
          {/* The story line first, then who you're posting as (Write.dc.html). */}
          {draft.mode === "story" ? (
            <Section title="Story">
              <Row
                label={story ? story.title : "Pick a story"}
                detail={story ? `${story.chapterCount} chapters · the chapter goes at the end` : "Chapters take the story's NSFW, warning and community"}
                right={editId ? undefined : <Icon icon={IconChevronRight} tone="pencil" />}
                // A chapter stays in its story when edited.
                onPress={editId ? undefined : () => setSheet("story")}
              />
            </Section>
          ) : null}

          <PostingAsChip anonymous={anonymous} onBeforeSwitch={() => draftStore.markReopen()} />

          {draft.mode === "thread" ? (
            <View style={{ gap: 8 }}>
              <Field
                label="Thread"
                value={draft.threadTitle}
                onChangeText={(t) => setDraft({ ...draft, threadTitle: t })}
                placeholder="Name the thread: posts with the same name join it"
                maxLength={120}
              />
              {threads.length ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {threads.map((t) => (
                    <Chip key={t} label={t} selected={draft.threadTitle === t} onPress={() => setDraft({ ...draft, threadTitle: t })} />
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}



          <TextInput
            value={draft.title}
            onChangeText={(t) => setDraft({ ...draft, title: t })}
            placeholder={draft.mode === "story" ? "Chapter title" : "Title (optional)"}
            placeholderTextColor={c.pencil}
            selectionColor={c.coral}
            maxLength={300}
            accessibilityLabel="Title"
            style={{ fontFamily: FONTS.serifMedium, fontSize: 24, color: c.ink, paddingVertical: 4 }}
          />
          <TextInput
            value={draft.text}
            onChangeText={(t) => setDraft({ ...draft, text: t })}
            selection={forced}
            onSelectionChange={(e) => {
              setSelection(e.nativeEvent.selection);
              setForced(undefined);
            }}
            placeholder={
              draft.mode === "vent"
                ? "What do you need to put down?"
                : draft.mode === "thread"
                  ? "Start the thread. Add the next part after posting."
                  : "Begin the chapter…"
            }
            placeholderTextColor={c.pencil}
            selectionColor={c.coral}
            multiline
            autoFocus={!draft.text}
            accessibilityLabel="Your post"
            textAlignVertical="top"
            style={{ fontFamily: FONTS.serif, fontSize: 19, lineHeight: 30, color: c.ink, minHeight: 200 }}
          />
          <MentionSuggestions
            people={suggest.people}
            onPick={(person) => {
              const next = suggest.pick(person);
              if (!next) return;
              setDraft({ ...draft, text: next.text });
              setSelection(next.selection);
              setForced(next.selection);
            }}
          />
          {draft.quoteOf ? <QuoteBox post={quoted} viewer={viewer} onRemove={() => setDraft({ ...draft, quoteOf: null })} /> : null}
          <Txt variant="meta" style={{ alignSelf: "flex-end", fontVariant: ["tabular-nums"] }}>
            {words} {words === 1 ? "word" : "words"}
          </Txt>

          {error ? (
            <Txt variant="small" tone="danger" accessibilityRole="alert">
              {error}
            </Txt>
          ) : null}

          <Section title="Options">
            {draft.mode === "vent" ? (
              <ToggleRow
                label="Post anonymously"
                detail={canBeAnonymous(draft) || draft.anonymous ? WRITE_OPTION_HINTS.anonymous : WRITE_OPTION_HINTS.anonymousUnavailable}
                value={draft.anonymous}
                disabled={!canBeAnonymous({ ...draft, visibility: draft.anonymous ? draft.visibility : "public" })}
                onChange={(v) => setDraft(withAnonymous(draft, v))}
              />
            ) : null}
            <ToggleRow
              label="Allow comments"
              detail={draft.commentsOpen ? WRITE_OPTION_HINTS.commentsOn : WRITE_OPTION_HINTS.commentsOff}
              value={draft.commentsOpen}
              onChange={(v) => setDraft({ ...draft, commentsOpen: v })}
            />
            <ToggleRow
              label="Allow reposts"
              detail={
                repostsPossible(draft)
                  ? draft.allowReposts
                    ? WRITE_OPTION_HINTS.repostsOn
                    : WRITE_OPTION_HINTS.repostsOff
                  : WRITE_OPTION_HINTS.repostsUnavailable
              }
              value={draft.allowReposts && repostsPossible(draft)}
              disabled={!repostsPossible(draft)}
              onChange={(v) => setDraft({ ...draft, allowReposts: v })}
            />
            <ToggleRow
              label="Allow reactions"
              detail={draft.reactionsOpen ? WRITE_OPTION_HINTS.reactionsOn : WRITE_OPTION_HINTS.reactionsOff}
              value={draft.reactionsOpen}
              onChange={(v) => setDraft({ ...draft, reactionsOpen: v })}
            />
            {/* A chapter takes its story's warning and NSFW flag. */}
            {draft.mode !== "story" ? (
              <>
                <ToggleRow
                  label="Content warning"
                  detail={cwOn ? WRITE_OPTION_HINTS.cwOn : WRITE_OPTION_HINTS.cwOff}
                  value={cwOn}
                  onChange={(v) => {
                    setCwOn(v);
                    if (!v) setDraft({ ...draft, contentWarning: "" });
                  }}
                />
                {cwOn ? (
                  <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
                    <Field
                      label="Content warning"
                      value={draft.contentWarning}
                      onChangeText={(t) => setDraft({ ...draft, contentWarning: t })}
                      placeholder={WRITE_OPTION_HINTS.cwPlaceholder}
                      maxLength={MAX_CONTENT_WARNING_LENGTH}
                      autoFocus={!draft.contentWarning}
                      hint="Readers see the post collapsed behind this."
                    />
                  </View>
                ) : null}
                <ToggleRow
                  label="NSFW"
                  detail={WRITE_OPTION_HINTS.nsfw}
                  value={draft.isNsfw}
                  onChange={(v) => setDraft({ ...draft, isNsfw: v })}
                />
              </>
            ) : null}
            <Divider />
            <Row label="Who can see it" detail={visibility.label} right={<Icon icon={IconChevronRight} tone="pencil" />} onPress={() => setSheet("visibility")} />
            {draft.mode !== "story" && communities.length ? (
              <Row label="Community" detail={community ? community.display_name ?? community.name : "None: your profile"} right={<Icon icon={IconChevronRight} tone="pencil" />} onPress={() => setSheet("community")} />
            ) : null}
            {canSchedule && !editId ? (
              <Row
                icon={IconCalendarTime}
                label="Schedule"
                detail={scheduled ? scheduled.toLocaleString() : "Post now"}
                right={<Icon icon={IconChevronRight} tone="pencil" />}
                onPress={() => setSheet("schedule")}
              />
            ) : null}
            <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
              <Field
                label="Tags"
                value={tagText}
                onChangeText={setTagText}
                placeholder="grief, night shift"
                autoCapitalize="none"
                hint="Separate with commas. Explicit sexual tags aren't allowed."
              />
            </View>
          </Section>
          {serverDraftId ? <Button label="Delete draft" kind="danger" onPress={deleteDraft} /> : null}
          {editId ? <Button label="Delete post" kind="danger" onPress={deletePost} /> : null}
      </KeyboardScroll>

      {/* Closing with unsaved words. */}
      <Sheet
        open={closeAsk}
        onClose={() => setCloseAsk(false)}
        title={editId ? "Discard your changes?" : serverDraftId ? "Save your changes?" : "Save this as a draft?"}
      >
        <View style={{ paddingHorizontal: SPACE.screen, paddingTop: 4, gap: 10 }}>
          <Txt variant="small" tone="pencil">
            {editId
              ? "Your post stays as it was."
              : serverDraftId
                ? "Your draft keeps what it had unless you save."
                : "Drafts are on your profile, here and on the website."}
          </Txt>
          {editId ? null : <Button label="Save draft" full loading={savingDraft} disabled={!hasWords || busy} onPress={saveDraft} />}
          <Button label="Discard" kind="danger" full onPress={discard} />
          <Button label={editId ? "Keep editing" : "Keep writing"} kind="ghost" full onPress={() => setCloseAsk(false)} />
        </View>
      </Sheet>

      <Sheet open={sheet === "visibility"} onClose={() => setSheet(null)} title="Who can see it">
        {VISIBILITY_OPTIONS.map((v) => {
          const off = draft.anonymous && v.value !== "public" && v.value !== "ghost";
          return (
            <Row
              key={v.value}
              label={v.label}
              detail={off ? "Not for anonymous posts" : v.detail}
              tone={draft.visibility === v.value ? "coral" : "ink"}
              onPress={
                off
                  ? undefined
                  : () => {
                      haptics.selection();
                      setDraft({ ...draft, visibility: v.value as Visibility });
                      setSheet(null);
                    }
              }
            />
          );
        })}
      </Sheet>

      <Sheet open={sheet === "community"} onClose={() => setSheet(null)} title="Post in">
        <Row label="No community (your profile)" tone={!draft.communityId ? "coral" : "ink"} onPress={() => {
            setDraft({ ...draft, communityId: null });
            setSheet(null);
          }} />
        {communities.map((cm) => (
          <Row
            key={cm.id}
            label={cm.display_name ?? cm.name}
            detail={cm.name}
            tone={draft.communityId === cm.id ? "coral" : "ink"}
            onPress={() => {
              setDraft({ ...draft, communityId: cm.id });
              setSheet(null);
            }}
          />
        ))}
      </Sheet>

      <Sheet open={sheet === "story"} onClose={() => setSheet(null)} title="Add a chapter to">
        {stories.map((s) => (
          <Row
            key={s.id}
            label={s.title}
            detail={`${s.chapterCount} chapters · ${s.status}`}
            tone={draft.storyId === s.id ? "coral" : "ink"}
            onPress={() => {
              setDraft({ ...draft, storyId: s.id });
              setSheet(null);
            }}
          />
        ))}
        <Row label="Start a new story" tone="coral" onPress={() => setSheet("newStory")} />
      </Sheet>

      <NewStorySheet
        open={sheet === "newStory"}
        onClose={() => setSheet(null)}
        onCreated={(s) => {
          setStories((list) => [s, ...list]);
          setDraft({ ...draft, storyId: s.id });
          setSheet(null);
        }}
      />

      <ScheduleSheet
        open={canSchedule && sheet === "schedule"}
        value={scheduled}
        onClose={() => setSheet(null)}
        onPick={(at) => {
          setDraft({ ...draft, scheduledFor: at ? at.toISOString() : null });
          setSheet(null);
        }}
      />
    </Screen>
  );
}

function NewStorySheet({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (s: StoryListItem) => void }) {
  const { api } = useSession();
  const [title, setTitle] = useState("");
  const [blurb, setBlurb] = useState("");
  const [cw, setCw] = useState("");
  const [nsfw, setNsfw] = useState(false);
  const [cover, setCover] = useState<CoverValue>({ url: null, alt: "" });
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function create() {
    if (!title.trim()) {
      setError("Give the story a title.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = { title: title.trim(), isNsfw: nsfw };
      if (blurb.trim()) body.blurb = blurb.trim();
      if (cw.trim()) body.contentWarning = cw.trim();
      if (cover.url) Object.assign(body, coverBody(cover));
      const { id } = await storiesApi.create(api, body);
      onCreated({
        id,
        authorId: "",
        title: title.trim(),
        blurb: blurb.trim() || null,
        coverUrl: cover.url,
        coverAlt: coverBody(cover).coverAlt,
        status: "ongoing",
        isNsfw: nsfw,
        contentWarning: cw.trim() || null,
        communityId: null,
        reads: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        chapterCount: 0,
      });
      setTitle("");
      setBlurb("");
      setCw("");
      setCover({ url: null, alt: "" });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet open={open} onClose={onClose} title="New story">
      <View style={{ padding: SPACE.screen, gap: 14 }}>
        <Field label="Title" value={title} onChangeText={setTitle} maxLength={200} />
        <Field label="Blurb (optional)" value={blurb} onChangeText={setBlurb} maxLength={300} multiline style={{ minHeight: 80, textAlignVertical: "top" }} />
        <Field label="Content warning (optional)" value={cw} onChangeText={setCw} maxLength={60} hint="Applies to every chapter." />
        <ToggleRow label="Mark NSFW" detail="Applies to every chapter." value={nsfw} onChange={setNsfw} />
        <StoryCoverField value={cover} onChange={setCover} onBusy={setUploading} />
        {error ? (
          <Txt variant="small" tone="danger">
            {error}
          </Txt>
        ) : null}
        <Button label="Create story" full loading={busy} disabled={uploading} onPress={create} />
      </View>
    </Sheet>
  );
}

function ScheduleSheet({
  open,
  value,
  onClose,
  onPick,
}: {
  open: boolean;
  value: Date | null;
  onClose: () => void;
  onPick: (at: Date | null) => void;
}) {
  const [dayOffset, setDayOffset] = useState(1);
  const [time, setTime] = useState("09:00");
  const [error, setError] = useState<string | null>(null);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    return { i, label: i === 0 ? "Today" : i === 1 ? "Tomorrow" : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric" }) };
  });
  function custom() {
    const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) {
      setError("Use 24-hour time, like 21:30.");
      return;
    }
    const at = new Date();
    at.setDate(at.getDate() + dayOffset);
    at.setHours(Number(m[1]), Number(m[2]), 0, 0);
    if (at.getTime() < Date.now() + 60_000) {
      setError("That time has passed. Pick a later one.");
      return;
    }
    setError(null);
    onPick(at);
  }
  return (
    <Sheet open={open} onClose={onClose} title="Schedule">
      {schedulePresets().map((p) => (
        <Row key={p.label} label={p.label} detail={p.at.toLocaleString()} onPress={() => onPick(p.at)} />
      ))}
      <Divider />
      <View style={{ padding: SPACE.screen, gap: 12 }}>
        <Txt variant="label">Pick a day and time</Txt>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {days.map((d) => (
            <Chip key={d.i} label={d.label} selected={dayOffset === d.i} onPress={() => setDayOffset(d.i)} />
          ))}
        </ScrollView>
        <Field label="Time" value={time} onChangeText={setTime} keyboardType="numbers-and-punctuation" maxLength={5} error={error} />
        <Button label="Schedule for then" full onPress={custom} />
        {value ? <Button label="Post now instead" kind="ghost" onPress={() => onPick(null)} /> : null}
      </View>
    </Sheet>
  );
}

/**
 * The header's Vent / Thread / Story switcher (Write.dc.html): small pills,
 * the picked one in ink.
 */
function ModeSwitch({
  value,
  onChange,
  modes = WRITE_MODES,
}: {
  value: WriteMode;
  onChange: (m: WriteMode) => void;
  modes?: readonly WriteMode[];
}) {
  const c = useColors();
  return (
    <View accessibilityRole="tablist" accessibilityLabel="What are you writing?" style={{ flexDirection: "row", gap: 2 }}>
      {modes.map((m) => {
        const on = m === value;
        return (
          <Pressable
            key={m}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (on) return;
              haptics.selection();
              onChange(m);
            }}
            hitSlop={{ top: 4, bottom: 4 }}
            style={{
              height: 36,
              paddingHorizontal: 13,
              borderRadius: RADII.pill,
              justifyContent: "center",
              backgroundColor: on ? c.ink : "transparent",
            }}
          >
            <Txt variant="small" style={{ fontFamily: FONTS.sansMedium, fontSize: 13, color: on ? c.paper : c.ink }}>
              {WRITE_MODE_LABELS[m]}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The post being quoted, under the text in quote mode (X takes it off). */
function QuoteBox({
  post,
  viewer,
  onRemove,
}: {
  post: FeedPost | null | "missing";
  viewer: ReturnType<typeof useViewerSettings>;
  onRemove: () => void;
}) {
  const c = useColors();
  const card =
    post && post !== "missing"
      ? quoteCardText(
          {
            id: post.id,
            available: true,
            author: {
              id: post.author?.id ?? "",
              username: post.author?.username ?? "",
              displayName: post.isAnonymous ? "Anonymous" : (post.author?.displayName ?? null),
              avatarUrl: post.author?.avatarUrl ?? null,
            },
            title: post.title ?? null,
            excerpt: htmlExcerpt(post.content),
            publishedAt: post.publishedAt,
            contentWarning: post.contentWarning ?? null,
            isNsfw: !!post.isNsfw,
          },
          viewer,
        )
      : post === "missing"
        ? quoteCardText({ id: "", available: false }, viewer)
        : null;
  return (
    <View
      style={{ flexDirection: "row", gap: 8, borderWidth: 1, borderColor: c.ruleStrong, borderRadius: RADII.card - 4, padding: 12, backgroundColor: c.paper }}
      accessibilityLabel="Quoting"
    >
      <View style={{ flex: 1, gap: 4 }}>
        <Txt variant="label" tone="pencil">
          Quoting
        </Txt>
        {!card ? (
          <Txt variant="small" tone="pencil">
            Loading…
          </Txt>
        ) : card.available ? (
          <>
            <Txt variant="small" style={{ fontFamily: FONTS.sansSemibold }} numberOfLines={1}>
              {card.author}
            </Txt>
            {card.title ? <Txt variant="uiStrong" numberOfLines={2}>{card.title}</Txt> : null}
            <Txt variant="small" tone={card.covered ? "pencil" : "ink"} numberOfLines={3}>
              {card.body}
            </Txt>
          </>
        ) : (
          <Txt variant="small" tone="pencil">
            {card.text}
          </Txt>
        )}
      </View>
      <IconButton icon={IconX} label="Don't quote" tone="pencil" size={16} onPress={onRemove} />
    </View>
  );
}

function htmlExcerpt(html: string): string {
  const text = htmlToPlainText(html);
  return text.length > 280 ? `${text.slice(0, 279).trimEnd()}…` : text;
}

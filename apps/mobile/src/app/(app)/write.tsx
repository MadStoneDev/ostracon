import { router, useFocusEffect, useLocalSearchParams, useNavigation, usePreventRemove } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { ApiError, friendlyError } from "@/api/http";
import { postsApi } from "@/api/posts";
import { storiesApi, type StoryListItem } from "@/api/stories";
import { KeyboardScroll } from "@/components/Keyboard";
import { FormatBar } from "@/components/FormatBar";
import { applyFormat } from "@/lib/rich-text";
import { canPostInCommunity } from "@ostracon/shared/community-rules";
import type { PostFormat } from "@ostracon/shared/rich-text";
import { IconCalendarTime, IconChevronDown, IconChevronRight, IconLifebuoy, IconListDetails, IconPencil, IconPlus, IconX } from "@/components/icons";
import { threadsApi } from "@/api/appeals";
import { THREAD_PICKER_TEXT, threadChipLabel, threadPickerLine, type ThreadSummary } from "@ostracon/shared/series";
import { DRAFTS_LINK, type DraftDetail, type DraftsPage } from "@ostracon/shared/profile-tabs";
import { PostingAsChip, VisibilityRows } from "@/components/PostingAsChip";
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
  communityAfterLoading,
  modesFor,
  parsePart,
  parseTags,
  repostsPossible,
  schedulePresets,
  tagSuggestions,
  inThread,
  withTagSuggestion,
  withThread,
  withAnonymous,
  withMode,
  withSensitiveAnswer,
  withStory,
  withoutQuote,
  type Draft,
  type SensitiveAnswer,
  type EditablePost,
} from "@/lib/compose";
import { appSafeTags } from "@/lib/tags";
import { useEntitlements } from "@/hooks/useEntitlements";
import { canUse } from "@/lib/entitlements";
import { haptics } from "@/lib/haptics";
import { postAsLabel } from "@ostracon/shared/posting-as";
import {
  ANONYMOUS_AFTER_PUBLISHING_PROMPT,
  ANONYMOUS_AUDIENCE_PROMPT,
  CONFIRM_SENSITIVE_CODE,
  CONFIRM_SENSITIVE_PROMPT,
  DELETE_POST_CONFIRM,
  LINK_ONLY_NOTE,
  MAX_CONTENT_WARNING_LENGTH,
  QUOTE_GONE_PROMPT,
  QUOTE_UNAVAILABLE_CODE,
  SENSITIVE_SWITCH,
  WRITE_OPTION_HINTS,
  anonymousAfterPublishing,
  anonymousAudienceBody,
  anonymousNeedsAudience,
  modeRevealsName,
  revealNamePrompt,
  threadRevealsName,
} from "@ostracon/shared/post-rules";
import { patchPostEverywhere, postKey, removePostEverywhere } from "@ostracon/shared/view-cache";
import { evictFromEveryHot, viewCache } from "@/state/cache";
import { WRITE_MODES, WRITE_MODE_HINTS, WRITE_MODE_LABELS, type WriteMode } from "@ostracon/shared/story-rules";
import { wordCount } from "@ostracon/shared/reading";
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

type Community = { id: string; name: string; display_name: string | null; post_permission?: string | null };

/**
 * Write: Post or Story (F.39: no Thread mode; a post joins a thread with
 * "Add to a thread" under the text, and "More options" holds its title and
 * part number); anonymous, comments, content warning, NSFW,
 * who can see it, a community, tags and scheduling. Posting as the current
 * account (the chip at the top), or anonymously.
 *
 * The header (Write.dc.html): X, the Post / Story switcher, and the coral
 * send icon, named "Post as @handle" or "Post anonymously"; under it,
 * Drafts with how many. Closing with unsaved words (X, Android's back, a
 * swipe down, Drafts) asks: Save draft, Discard or Keep writing. A draft is
 * kept on the server (Drafts, here and on the website). `?thread=<slug>&part=N`
 * (Add part N) opens with that thread picked. `?draft=<id>` carries on with a
 * saved draft: saving updates it (tags included), posting publishes it (so
 * it leaves Drafts), and it can be deleted from here. Its story stays as
 * it was saved, and its community does until you pick another (F.35).
 */
export default function Write() {
  const c = useColors();
  const params = useLocalSearchParams<{
    community?: string;
    story?: string;
    mode?: string;
    draft?: string;
    quote?: string;
    edit?: string;
    thread?: string;
    part?: string;
  }>();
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
    if (saved && (!params.quote || saved.quoteOf === params.quote)) {
      const kept = { ...EMPTY_DRAFT, ...saved };
      // "Post to…" from a community, or a story just made (/story/new):
      // the words you had stay, going where you asked. Anonymous words
      // wait for the question below before they become a named chapter.
      if (params.story && modeRevealsName(kept.anonymous, kept.mode, "story")) return kept;
      if (params.story) return { ...withMode(kept, "story"), storyId: params.story };
      if (params.community) return { ...(kept.mode === "story" ? withMode(kept, "vent") : kept), communityId: params.community };
      return kept;
    }
    // (An old ?mode=thread opens a Post.)
    const mode: WriteMode = params.story ? "story" : "vent";
    return {
      ...EMPTY_DRAFT,
      mode: params.quote ? "vent" : mode,
      communityId: params.community ?? null,
      storyId: params.quote ? null : (params.story ?? null),
      quoteOf: params.quote ?? null,
    };
  });
  const [tagText, setTagText] = useState(draft.tags.join(", "));
  /** Existing tags, for suggestions as you type (explicit ones never shown). */
  const [knownTags, setKnownTags] = useState<string[]>([]);
  // F.30: a change that would show the post to more people or put your name
  // on it waits for an answer. "audience": Anonymous from Followers or
  // Mutuals (Public / Link only / Cancel). A mode: an anonymous vent becoming
  // a thread or chapter (Switch / Cancel).
  const [ask, setAsk] = useState<
    | null
    | { kind: "audience" }
    | { kind: "published" }
    | { kind: "mode"; mode: WriteMode; storyId?: string }
    | { kind: "thread"; thread: { slug: string | null; title: string; nextPart?: number | null } }
  >(() =>
    draft.anonymous && draft.mode === "vent" && params.story && !params.edit
      ? { kind: "mode", mode: "story", storyId: params.story }
      : null,
  );
  // Editing a post that's up with your name on it: going anonymous asks first (F.35).
  const [wasNamed, setWasNamed] = useState(false);
  // Publishing found the quoted post gone: post without it, or cancel.
  const [quoteGone, setQuoteGone] = useState(false);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [stories, setStories] = useState<StoryListItem[]>([]);
  const [threads, setThreads] = useState<ThreadSummary[] | null>(null);
  // "Add to a thread": the sheet, and naming a new thread in it.
  const [naming, setNaming] = useState<string | null>(null);
  // "More options" under the thread chip (open when a title is already there).
  const [moreOpen, setMoreOpen] = useState(false);
  // Drafts in the header: how many there are.
  const [draftCount, setDraftCount] = useState<number | null>(null);
  // Leaving for Drafts (the header link) rather than closing.
  const toDrafts = useRef(false);
  const [communitiesLoaded, setCommunitiesLoaded] = useState(false);
  // The draft's or post's own community, when it isn't in that list.
  const [otherCommunity, setOtherCommunity] = useState<Community | null>(null);
  // The formatting bar shows while the post's text has focus.
  const [bodyFocused, setBodyFocused] = useState(false);
  const [sheet, setSheet] = useState<null | "visibility" | "community" | "story" | "schedule" | "thread">(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Crisis wording going up unmarked: the server asked (409
  // confirm_sensitive); nothing was saved until the writer answers (F.33).
  const [sensitiveAsk, setSensitiveAsk] = useState(false);
  // "Need help now?" closes the question for Help; it's back on return.
  const askAgain = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!askAgain.current) return;
      askAgain.current = false;
      setSensitiveAsk(true);
    }, []),
  );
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
          "title, content, comments_open, reactions_open, is_nsfw, is_anonymous, visibility, content_warning, community_id, series_title, series_position, story_id, allow_reposts, quote_of, is_sensitive, revision, is_draft",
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
        setWasNamed(
          anonymousAfterPublishing({
            // (A scheduled post isn't up yet.)
            published: !(post.data as { is_draft: boolean | null }).is_draft,
            savedAnonymous: !!(post.data as { is_anonymous: boolean | null }).is_anonymous,
          }),
        );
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
    // Where you can post: communities you're in, less moderators-only ones
    // you don't moderate (the server refuses those too).
    supabase
      .from("community_members")
      .select("community_id, role, communities:community_id(id, name, display_name, post_permission)")
      .eq("user_id", userId)
      .then(({ data, error: failed }) => {
        // Not knowing isn't "none": the draft's community stays (F.35).
        if (failed) return;
        const list = ((data ?? []) as { role: string | null; communities: unknown }[])
          .map((r) => ({ role: r.role, c: (Array.isArray(r.communities) ? r.communities[0] : r.communities) as Community | null }))
          .filter((x): x is { role: string | null; c: Community } => !!x.c)
          .filter((x) => canPostInCommunity({ member: true, role: x.role, postPermission: x.c.post_permission }))
          .map((x) => x.c);
        setCommunities(list);
        setCommunitiesLoaded(true);
      });
    storiesApi
      .mine(api)
      .then((r) => setStories(r.stories))
      .catch(() => {});
    threadsApi
      .mine(api)
      .then((r) => setThreads(r.threads))
      .catch(() => setThreads([]));
    api
      .get<DraftsPage>("/api/me/drafts?limit=1")
      .then((r) => setDraftCount(typeof r.total === "number" ? r.total : null))
      .catch(() => {});
    supabase
      .from("tags")
      .select("tag, category")
      .order("tag")
      .limit(2000)
      .then(({ data }) => {
        setKnownTags(appSafeTags((data ?? []) as { tag: string; category: string | null }[]).map((t) => t.tag));
      });
  }, [api, supabase, userId]);

  // "Add part N" (F.39): ?thread=<slug>&part=N, once your threads are in.
  const threadFromUrl = useRef(false);
  useEffect(() => {
    if (threadFromUrl.current || !threads || !params.thread || editId || params.draft) return;
    threadFromUrl.current = true;
    const t = threads.find((x) => x.slug === params.thread);
    if (!t) return;
    const part = parsePart(params.part ?? "");
    setDraft({ ...withThread(withMode(draft, "vent"), { slug: t.slug, title: t.title, nextPart: t.nextPart }), ...(part ? { threadPosition: part } : {}) });
    // Once, when the list arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threads]);
  // A post with a title opens with More options showing it.
  useEffect(() => {
    if (draft.title.trim()) setMoreOpen(true);
    // Only when a saved post or draft loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingDraft]);

  // On the server already: its mode, story and community are its own (F.35).
  const saved = !!editId || !!serverDraftId || (loadingDraft && !!params.draft);
  const modes = modesFor({ saved, mode: draft.mode });
  const listed = communities.find((x) => x.id === draft.communityId);
  const community = listed ?? (otherCommunity?.id === draft.communityId ? otherCommunity : undefined);
  useEffect(() => {
    const id = draft.communityId;
    if (!id || listed) return;
    let live = true;
    supabase
      .from("communities")
      .select("id, name, display_name")
      .eq("id", id)
      .maybeSingle()
      .then(({ data }) => {
        if (live && data) setOtherCommunity(data as Community);
      });
    return () => {
      live = false;
    };
  }, [supabase, draft.communityId, listed]);
  // A community you can't post in (moderators-only, or left since): drop it
  // once the list is in, so the post goes to your profile instead of failing.
  // An edit or a saved draft keeps its community (the server decides).
  useEffect(() => {
    if (!communitiesLoaded || loadingDraft) return;
    const next = communityAfterLoading({ communityId: draft.communityId }, { saved, loaded: communities.map((x) => x.id) });
    if (next !== draft.communityId) {
      setDraftState((d) => ({ ...d, communityId: next }));
      setError("You can't post in that community, so this will go on your profile.");
    }
  }, [communitiesLoaded, loadingDraft, communities, draft.communityId, saved]);

  /** The formatting bar: wrap (or unwrap) the selection in marks (src/lib/rich-text.ts). */
  function format(f: PostFormat) {
    const sel = selection ?? { start: draft.text.length, end: draft.text.length };
    const next = applyFormat(draft.text, sel, f);
    setDraft({ ...draft, text: next.text });
    setSelection(next.selection);
    setForced(next.selection);
  }
  const story = stories.find((s) => s.id === draft.storyId);
  // A new chapter's "Allow reposts" starts at the previous chapter's (F.31),
  // once per story picked: "Add chapter" from a story, the sheet, or a story
  // just made. Edits and resumed drafts keep their own.
  const repostsFromStory = useRef<string | null>(null);
  useEffect(() => {
    if (editId || params.draft || draft.mode !== "story" || !story) return;
    if (repostsFromStory.current === story.id) return;
    repostsFromStory.current = story.id;
    setDraft(withStory(draft, story));
    // Only when the picked story (or the list) changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story?.id, draft.mode, editId, params.draft]);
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

  /** Out of Write: closed, or on to Drafts (the header link). */
  const away = () => (toDrafts.current ? router.replace("/drafts") : closeScreen());

  function close() {
    toDrafts.current = false;
    if (unsaved) {
      setCloseAsk(true);
      return;
    }
    if (!editId) draftStore.clear();
    leave(away);
  }

  /** The header's Drafts link: unsaved words ask first, as closing does. */
  function openDrafts() {
    toDrafts.current = true;
    if (unsaved) {
      setCloseAsk(true);
      return;
    }
    if (!editId) draftStore.clear();
    leave(away);
  }

  function discard() {
    setCloseAsk(false);
    if (!editId) draftStore.clear();
    leave(away);
  }

  /** Edit: save the post in place, update every cached copy, and go back to it. */
  async function saveEdit(id: string, withTags: Draft, answer: SensitiveAnswer | null) {
    const { path, body } = buildPostEdit(withTags, id);
    const sent = withSensitiveAnswer(body, answer);
    await api.patch<{ id: string }>(path, sent);
    haptics.light();
    // Whatever the reload below brings back: Sensitive posts are never in Hot.
    if (sent.isSensitive === true) evictFromEveryHot(id);
    const [fresh] = await loadPosts(supabase, [id], userId).catch(() => [] as FeedPost[]);
    if (fresh) {
      viewCache.set(userId, postKey(id), fresh);
      patchPostEverywhere<FeedPost>(viewCache, userId, id, () => fresh);
    }
    toast("Saved");
    leave(() => closeScreen());
  }

  /** The server asked whether crisis wording should be marked sensitive (F.33). */
  const asksSensitive = (e: unknown) => e instanceof ApiError && e.status === 409 && e.body.code === CONFIRM_SENSITIVE_CODE;

  /** Saved, but something after it failed (the tags): trying again starts from that save. */
  function noteSavedVersion(e: unknown) {
    const revision = e instanceof ApiError ? e.body.revision : undefined;
    if (typeof revision === "number") setDraftState((d) => ({ ...d, revision }));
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

  /** Asked first: Anonymous from Followers or Mutuals, or an anonymous vent changing mode. */
  function setAnonymous(on: boolean) {
    if (on && anonymousNeedsAudience(draft.visibility)) {
      setAsk({ kind: "audience" });
      return;
    }
    if (on && wasNamed) {
      setAsk({ kind: "published" });
      return;
    }
    setDraft(withAnonymous(draft, on));
  }
  /** A pick in "Add to a thread". Anonymous asks first: threads show your name (F.30). */
  function pickThread(thread: { slug: string | null; title: string; nextPart?: number | null } | null) {
    setSheet(null);
    setNaming(null);
    if (thread && threadRevealsName(anonymous, true)) {
      setAsk({ kind: "thread", thread });
      return;
    }
    setDraft(withThread(draft, thread));
  }
  function setMode(m: WriteMode) {
    if (modeRevealsName(draft.anonymous, draft.mode, m)) {
      setAsk({ kind: "mode", mode: m });
      return;
    }
    setDraft(withMode(draft, m));
  }

  /** Post, publish, schedule or save an edit; `answer` replies to 409 confirm_sensitive. */
  async function submit(from: Draft = draft, answer: SensitiveAnswer | null = null) {
    const withTags = { ...from, tags: parseTags(tagText), scheduledFor: scheduled ? from.scheduledFor : null };
    const check = checkDraft(withTags);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    setBusy(true);
    if (editId) {
      try {
        await saveEdit(editId, withTags, answer);
      } catch (e) {
        noteSavedVersion(e);
        if (asksSensitive(e)) setSensitiveAsk(true);
        else setError(friendlyError(e));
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
            return api.patch<{ id: string }>(path, withSensitiveAnswer(body, answer));
          })()
        : await (() => {
            const { path, body } = buildRequest(withTags);
            return postsApi.create(api, path, withSensitiveAnswer(body, answer));
          })();
      haptics.light();
      draftStore.clear();
      if (scheduled) {
        toast(`Scheduled for ${scheduled.toLocaleString()}`);
        leave(() => closeScreen());
      } else {
        leave(() => router.replace(`/post/${res.id}`));
      }
    } catch (e) {
      noteSavedVersion(e);
      // The quoted post went away (or stopped allowing quotes) since this
      // was written: ask, rather than post something else.
      if (e instanceof ApiError && e.body.code === QUOTE_UNAVAILABLE_CODE) setQuoteGone(true);
      else if (asksSensitive(e)) setSensitiveAsk(true);
      else setError(friendlyError(e));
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
      leave(away);
    } catch (e) {
      noteSavedVersion(e);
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
  const swipe = useSwipeDown(close, Platform.OS === "android");

  return (
    <Screen edges={["top", "bottom"]}>
      {/* Write.dc.html: X, the Post / Story switcher in the middle, the send icon. No title, no words. */}
      <View
        {...swipe.panHandlers}
        style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8, height: 60, borderBottomWidth: 1, borderBottomColor: c.rule }}
      >
        <IconButton icon={IconX} label="Close" onPress={close} />
        <View style={{ flex: 1, alignItems: "center" }}>
          {modes.length === 1 ? (
            <Txt variant="small" style={{ fontFamily: FONTS.sansMedium }}>
              {WRITE_MODE_LABELS.story}
            </Txt>
          ) : (
            <ModeSwitch
              value={draft.mode}
              modes={modes}
              onChange={setMode}
            />
          )}
        </View>
        <SendButton
          label={postAsLabel(account.username, anonymous, verb)}
          ready={!!draft.text.trim() && !loadingDraft && !savingDraft}
          busy={busy}
          onPress={() => submit()}
        />
      </View>
      {/* Drafts, with how many (F.39): the header area, under the bar. */}
      <View style={{ flexDirection: "row", paddingHorizontal: 8, paddingVertical: 2, borderBottomWidth: 1, borderBottomColor: c.rule }}>
        <Pressable
          onPress={openDrafts}
          accessibilityRole="link"
          accessibilityLabel={draftCount ? `${DRAFTS_LINK}, ${draftCount}` : DRAFTS_LINK}
          hitSlop={4}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            minHeight: 40,
            paddingHorizontal: 8,
            borderRadius: RADII.pill,
            backgroundColor: pressed ? c.sand : "transparent",
          })}
        >
          <Icon icon={IconPencil} size={16} tone="pencil" />
          <Txt variant="small" style={{ fontFamily: FONTS.sansMedium }}>
            {DRAFTS_LINK}
          </Txt>
          {draftCount ? (
            <View style={{ minWidth: 22, paddingHorizontal: 6, borderRadius: RADII.pill, backgroundColor: c.sand, alignItems: "center" }}>
              <Txt variant="meta" style={{ fontVariant: ["tabular-nums"] }}>
                {draftCount}
              </Txt>
            </View>
          ) : null}
        </Pressable>
      </View>
      <KeyboardScroll
        contentContainerStyle={{ padding: SPACE.screen, gap: 16 }}
        footer={bodyFocused ? <FormatBar onFormat={format} /> : null}
      >
          {/* What the picked mode is for: "Share an update or vent" under Post (F.31). */}
          <Txt variant="small" tone="pencil" accessibilityLiveRegion="polite" style={{ marginTop: -6 }}>
            {WRITE_MODE_HINTS[draft.mode]}
          </Txt>
          {/* The story line first, then who you're posting as (Write.dc.html). */}
          {draft.mode === "story" ? (
            <Section title="Story">
              <Row
                label={story ? story.title : saved ? "The story it was saved in" : "Pick a story"}
                detail={story ? `${story.chapterCount} chapters · the chapter goes at the end` : "Chapters take the story's NSFW, warning and community"}
                right={saved ? undefined : <Icon icon={IconChevronRight} tone="pencil" />}
                // A chapter stays in its story once it's saved.
                onPress={saved ? undefined : () => setSheet("story")}
              />
            </Section>
          ) : null}

          {/* Who it's from and who can see it, in one chip (F.38). */}
          <PostingAsChip
            anonymous={anonymous}
            visibility={draft.visibility}
            onVisibility={(v) => setDraft({ ...draft, visibility: v })}
            onBeforeSwitch={() => draftStore.markReopen()}
          />

          {/* A chapter's title sits above its text; a post's is in More options (F.39). */}
          {draft.mode === "story" ? (
            <TextInput
              value={draft.title}
              onChangeText={(t) => setDraft({ ...draft, title: t })}
              placeholder="Chapter title"
              placeholderTextColor={c.pencil}
              selectionColor={c.coral}
              maxLength={300}
              accessibilityLabel="Chapter title"
              style={{ fontFamily: FONTS.serifMedium, fontSize: 24, color: c.ink, paddingVertical: 4 }}
            />
          ) : null}
          <TextInput
            value={draft.text}
            onChangeText={(t) => setDraft({ ...draft, text: t })}
            selection={forced}
            onSelectionChange={(e) => {
              setSelection(e.nativeEvent.selection);
              setForced(undefined);
            }}
            placeholder={draft.mode === "vent" ? "What's on your mind?" : "Begin the chapter…"}
            placeholderTextColor={c.pencil}
            selectionColor={c.coral}
            multiline
            autoFocus={!draft.text}
            onFocus={() => setBodyFocused(true)}
            onBlur={() => setBodyFocused(false)}
            accessibilityLabel="Your post"
            accessibilityHint="Bold, italic, strikethrough and spoilers are in the bar above the keyboard"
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
          {draft.quoteOf ? <QuoteBox post={quoted} viewer={viewer} onRemove={() => setDraft(withoutQuote(draft))} /> : null}
          <Txt variant="meta" style={{ alignSelf: "flex-end", fontVariant: ["tabular-nums"] }}>
            {words} {words === 1 ? "word" : "words"}
          </Txt>

          {/* Under the text (F.39): Add to a thread, then More options (collapsed). */}
          {draft.mode === "vent" ? (
            <View style={{ gap: 10 }}>
              <ThreadChip
                label={inThread(draft) ? threadChipLabel(draft.threadTitle, draft.threadPosition) : THREAD_PICKER_TEXT.add}
                picked={inThread(draft)}
                onPress={() => setSheet("thread")}
              />
              <Pressable
                onPress={() => setMoreOpen((o) => !o)}
                accessibilityRole="button"
                accessibilityState={{ expanded: moreOpen }}
                hitSlop={4}
                style={{ flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", minHeight: 40 }}
              >
                <Txt variant="small" tone="pencil" style={{ fontFamily: FONTS.sansMedium }}>
                  {THREAD_PICKER_TEXT.moreOptions}
                </Txt>
                <View style={{ transform: [{ rotate: moreOpen ? "180deg" : "0deg" }] }}>
                  <Icon icon={IconChevronDown} size={16} tone="pencil" />
                </View>
              </Pressable>
              {moreOpen ? (
                <View style={{ gap: 12, padding: 12, borderRadius: RADII.card, borderWidth: 1, borderColor: c.rule, backgroundColor: c.paper }}>
                  <Field
                    label={THREAD_PICKER_TEXT.postTitle}
                    value={draft.title}
                    onChangeText={(t) => setDraft({ ...draft, title: t })}
                    maxLength={300}
                  />
                  {inThread(draft) ? (
                    <Field
                      label={THREAD_PICKER_TEXT.part}
                      value={draft.threadPosition ? String(draft.threadPosition) : ""}
                      onChangeText={(t) => setDraft({ ...draft, threadPosition: parsePart(t) })}
                      keyboardType="number-pad"
                      maxLength={4}
                    />
                  ) : null}
                </View>
              ) : null}
            </View>
          ) : null}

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
                onChange={setAnonymous}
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
                {/* Directly under Content warning (F.33). */}
                <ToggleRow
                  label={SENSITIVE_SWITCH.label}
                  detail={SENSITIVE_SWITCH.description}
                  value={draft.isSensitive}
                  onChange={(v) => setDraft({ ...draft, isSensitive: v })}
                />
                <ToggleRow
                  label="NSFW"
                  detail={WRITE_OPTION_HINTS.nsfw}
                  value={draft.isNsfw}
                  onChange={(v) => setDraft({ ...draft, isNsfw: v })}
                />
              </>
            ) : (
              // A chapter has no warning of its own (its story's), but is sensitive on its own.
              <ToggleRow
                label={SENSITIVE_SWITCH.label}
                detail={SENSITIVE_SWITCH.description}
                value={draft.isSensitive}
                onChange={(v) => setDraft({ ...draft, isSensitive: v })}
              />
            )}
            <Divider />
            <Row label="Who can see it" detail={visibility.label} right={<Icon icon={IconChevronRight} tone="pencil" />} onPress={() => setSheet("visibility")} />
            {draft.visibility === "ghost" ? (
              <Txt variant="meta" style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
                {LINK_ONLY_NOTE}
              </Txt>
            ) : null}
            {draft.mode !== "story" && (communities.length || draft.communityId) ? (
              <Row label="Community" detail={community ? community.display_name ?? community.name : draft.communityId ? "The community it was saved in" : "None: your profile"} right={<Icon icon={IconChevronRight} tone="pencil" />} onPress={() => setSheet("community")} />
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
              {tagSuggestions(tagText, knownTags).length ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }} accessibilityLabel="Suggested tags">
                  {tagSuggestions(tagText, knownTags).map((t) => (
                    <Chip key={t} label={`#${t}`} onPress={() => setTagText(withTagSuggestion(tagText, t))} />
                  ))}
                </View>
              ) : null}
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
        <VisibilityRows
          anonymous={draft.anonymous}
          value={draft.visibility}
          onPick={(v) => {
            setDraft({ ...draft, visibility: v });
            setSheet(null);
          }}
        />
      </Sheet>

      {/* Anonymous from Followers or Mutuals: nothing changes until they pick (F.30). */}
      <Sheet open={ask?.kind === "audience"} onClose={() => setAsk(null)} title={ANONYMOUS_AUDIENCE_PROMPT.title}>
        <View style={{ paddingHorizontal: SPACE.screen, paddingTop: 4, gap: 10 }}>
          <Txt variant="small" tone="pencil">
            {anonymousAudienceBody(wasNamed)}
          </Txt>
          <Button
            label={ANONYMOUS_AUDIENCE_PROMPT.public}
            full
            onPress={() => {
              setAsk(null);
              setDraft(withAnonymous(draft, true, "public"));
            }}
          />
          <Button
            label={ANONYMOUS_AUDIENCE_PROMPT.linkOnly}
            kind="secondary"
            full
            onPress={() => {
              setAsk(null);
              setDraft(withAnonymous(draft, true, "ghost"));
            }}
          />
          <Txt variant="meta">{LINK_ONLY_NOTE}</Txt>
          <Button label={ANONYMOUS_AUDIENCE_PROMPT.cancel} kind="ghost" full onPress={() => setAsk(null)} />
        </View>
      </Sheet>

      {/* A published post with your name going anonymous: what that can't undo (F.35). */}
      <Sheet open={ask?.kind === "published"} onClose={() => setAsk(null)} title={ANONYMOUS_AFTER_PUBLISHING_PROMPT.title}>
        <View style={{ paddingHorizontal: SPACE.screen, paddingTop: 4, gap: 10 }}>
          <Txt variant="small" tone="pencil">
            {ANONYMOUS_AFTER_PUBLISHING_PROMPT.body}
          </Txt>
          <Button
            label={ANONYMOUS_AFTER_PUBLISHING_PROMPT.confirm}
            full
            onPress={() => {
              setAsk(null);
              setDraft(withAnonymous(draft, true));
            }}
          />
          <Button label={ANONYMOUS_AFTER_PUBLISHING_PROMPT.cancel} kind="ghost" full onPress={() => setAsk(null)} />
        </View>
      </Sheet>

      {/* An anonymous vent becoming a thread or chapter: the name never comes back silently. */}
      <Sheet
        open={ask?.kind === "mode" || ask?.kind === "thread"}
        onClose={() => setAsk(null)}
        title={revealNamePrompt(account.username).title}
      >
        <View style={{ paddingHorizontal: SPACE.screen, paddingTop: 4, gap: 10 }}>
          <Txt variant="small" tone="pencil">
            {revealNamePrompt(account.username).body}
          </Txt>
          <Button
            label={revealNamePrompt(account.username).confirm}
            full
            onPress={() => {
              if (ask?.kind === "mode") {
                const next = withMode(draft, ask.mode);
                setDraft(ask.storyId ? { ...next, storyId: ask.storyId } : next);
              }
              // withThread takes anonymity off: the name shows, as asked.
              if (ask?.kind === "thread") setDraft(withThread(draft, ask.thread));
              setAsk(null);
            }}
          />
          <Button label={revealNamePrompt(account.username).cancel} kind="ghost" full onPress={() => setAsk(null)} />
        </View>
      </Sheet>

      {/* Crisis wording going up unmarked (409 confirm_sensitive): nothing is saved yet (F.33). */}
      <Sheet open={sensitiveAsk} onClose={() => setSensitiveAsk(false)} title={CONFIRM_SENSITIVE_PROMPT.title}>
        <View style={{ paddingHorizontal: SPACE.screen, paddingTop: 4, gap: 12 }}>
          <Txt variant="ui">{CONFIRM_SENSITIVE_PROMPT.body}</Txt>
          <Pressable
            onPress={() => {
              // A sheet would stay above Help: close it, and ask again on return.
              askAgain.current = true;
              setSensitiveAsk(false);
              router.push("/help");
            }}
            accessibilityRole="button"
            accessibilityHint="Opens crisis lines"
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              minHeight: 48,
              paddingHorizontal: 14,
              borderRadius: RADII.input,
              backgroundColor: c.coralTint,
              opacity: pressed ? 0.8 : 1,
            })}
          >
            <Icon icon={IconLifebuoy} size={20} color={c.coralInk} />
            <Txt variant="uiStrong" style={{ flex: 1, color: c.coralInk }}>
              {CONFIRM_SENSITIVE_PROMPT.help}
            </Txt>
            <Icon icon={IconChevronRight} size={18} color={c.coralInk} />
          </Pressable>
          <Divider />
          <Txt variant="small" tone="pencil">
            {CONFIRM_SENSITIVE_PROMPT.question}
          </Txt>
          <Button
            label={CONFIRM_SENSITIVE_PROMPT.confirm}
            kind="coral"
            full
            loading={busy}
            onPress={() => {
              setSensitiveAsk(false);
              const next = { ...draft, isSensitive: true };
              setDraft(next);
              void submit(next, "mark");
            }}
          />
          <Button
            label={CONFIRM_SENSITIVE_PROMPT.postAsIs}
            kind="secondary"
            full
            disabled={busy}
            onPress={() => {
              setSensitiveAsk(false);
              void submit(draft, "as-is");
            }}
          />
          <Button label={CONFIRM_SENSITIVE_PROMPT.cancel} kind="ghost" full onPress={() => setSensitiveAsk(false)} />
        </View>
      </Sheet>

      {/* Publishing found the quoted post gone. */}
      <Sheet open={quoteGone} onClose={() => setQuoteGone(false)} title={QUOTE_GONE_PROMPT.title}>
        <View style={{ paddingHorizontal: SPACE.screen, paddingTop: 4, gap: 10 }}>
          <Txt variant="small" tone="pencil">
            {QUOTE_GONE_PROMPT.body}
          </Txt>
          <Button
            label={QUOTE_GONE_PROMPT.confirm}
            full
            loading={busy}
            onPress={() => {
              setQuoteGone(false);
              const next = withoutQuote(draft);
              setDraft(next);
              void submit(next);
            }}
          />
          <Button label={QUOTE_GONE_PROMPT.cancel} kind="ghost" full onPress={() => setQuoteGone(false)} />
        </View>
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

      {/* Add to a thread (F.39): start one (just a name), one of yours, or none. */}
      <Sheet
        open={sheet === "thread"}
        onClose={() => {
          setSheet(null);
          setNaming(null);
        }}
        title={THREAD_PICKER_TEXT.sheetTitle}
      >
        {naming !== null ? (
          <View style={{ paddingHorizontal: SPACE.screen, paddingTop: 4, gap: 12 }}>
            <Field
              label={THREAD_PICKER_TEXT.nameLabel}
              value={naming}
              onChangeText={setNaming}
              placeholder={THREAD_PICKER_TEXT.namePlaceholder}
              maxLength={120}
              autoFocus
              onSubmitEditing={() => naming.trim() && pickThread({ slug: null, title: naming.trim() })}
            />
            <Button label={THREAD_PICKER_TEXT.create} full disabled={!naming.trim()} onPress={() => pickThread({ slug: null, title: naming.trim() })} />
            <Button label="Back" kind="ghost" full onPress={() => setNaming(null)} />
          </View>
        ) : (
          <>
            <Row
              icon={IconPlus}
              label={THREAD_PICKER_TEXT.startNew}
              detail={THREAD_PICKER_TEXT.startNewHint}
              tone="coral"
              right={<Icon icon={IconChevronRight} tone="pencil" />}
              onPress={() => setNaming("")}
            />
            <Divider />
            <Txt variant="label" style={{ paddingHorizontal: SPACE.screen, paddingTop: 12, paddingBottom: 4 }}>
              {THREAD_PICKER_TEXT.yours}
            </Txt>
            {threads === null ? (
              <Txt variant="small" tone="pencil" style={{ paddingHorizontal: SPACE.screen, paddingVertical: 10 }}>
                Loading…
              </Txt>
            ) : threads.length === 0 ? (
              <Txt variant="small" tone="pencil" style={{ paddingHorizontal: SPACE.screen, paddingVertical: 10 }}>
                {THREAD_PICKER_TEXT.empty}
              </Txt>
            ) : (
              threads.map((t) => (
                <Row
                  key={t.slug}
                  label={t.title}
                  detail={threadPickerLine(t)}
                  tone={draft.threadSlug === t.slug ? "coral" : "ink"}
                  onPress={() => pickThread({ slug: t.slug, title: t.title, nextPart: t.nextPart })}
                />
              ))
            )}
            <Divider />
            <Row
              label={THREAD_PICKER_TEXT.none}
              detail={THREAD_PICKER_TEXT.noneHint}
              tone={!inThread(draft) ? "coral" : "ink"}
              onPress={() => pickThread(null)}
            />
          </>
        )}
      </Sheet>

      <Sheet open={sheet === "story"} onClose={() => setSheet(null)} title="Add a chapter to">
        {stories.map((s) => (
          <Row
            key={s.id}
            label={s.title}
            detail={`${s.chapterCount} chapters · ${s.status}`}
            tone={draft.storyId === s.id ? "coral" : "ink"}
            onPress={() => {
              // The effect above sets "Allow reposts" from the story (F.31).
              setDraft({ ...draft, storyId: s.id });
              setSheet(null);
            }}
          />
        ))}
        <Row
          label="Start a new story"
          tone="coral"
          onPress={() => {
            // The full story form (as the website's); it comes back here with
            // the story picked, and the words you've written stay.
            setSheet(null);
            draftStore.set({ ...draft, tags: parseTags(tagText) });
            leave(() => router.replace("/story/new"));
          }}
        />
      </Sheet>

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
 * The header's Post / Story switcher (Write.dc.html): small pills,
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

/**
 * "Add to a thread" (F.39): dashed while empty; coral once a thread is
 * picked, reading "<Thread name> · Part N". Opens the picker sheet.
 */
function ThreadChip({ label, picked, onPress }: { label: string; picked: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityHint="Opens the thread picker"
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        alignSelf: "flex-start",
        maxWidth: "100%",
        minHeight: 44,
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: RADII.pill,
        borderWidth: 1,
        borderStyle: picked ? "solid" : "dashed",
        borderColor: picked ? c.coral : c.ruleStrong,
        backgroundColor: picked ? c.coralTint : pressed ? c.sand : "transparent",
      })}
    >
      <Icon icon={IconListDetails} size={16} color={picked ? c.coralInk : c.pencil} />
      <Txt variant="small" style={{ fontFamily: FONTS.sansMedium, flexShrink: 1, color: c.ink }}>
        {label}
      </Txt>
    </Pressable>
  );
}

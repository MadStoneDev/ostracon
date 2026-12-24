"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import dynamic from "next/dynamic";
import { createClient } from "@/utils/supabase/client";
import { createFragment, updateFragment, deleteFragment } from "@/actions/fragment-actions";

const PostEditor = dynamic(() => import("@/components/feed/post-editor"), {
  ssr: false,
  loading: () => <div className="h-[200px] animate-pulse bg-sand rounded-card motion-reduce:animate-none" />,
});

import { IconChevronDown, IconMask, IconNotes, IconTrash, IconX } from "@tabler/icons-react";
import Link from "next/link";
import { SendButton } from "@/components/ui/send-button";
import { Sheet, SheetContent } from "@/components/ui/sheet";

import CommunitySelector from "@/components/ui/community-selector";

import type { User } from "@supabase/supabase-js";
import type { Database } from "../../../../database.types";
import TagSelector from "@/components/ui/tag-selector";
import ThreadPicker, { type PickedThread } from "@/components/feed/post/thread-picker";
import { listMyThreadsAction } from "@/actions/series-actions";
import { THREAD_PICKER_TEXT } from "@ostracon/shared/series";
import { DRAFTS_LINK, DRAFTS_PATH } from "@ostracon/shared/profile-tabs";
import StoryPicker, { type PickedStory } from "@/components/feed/post/story-picker";
import SchedulePicker from "@/components/feed/post/schedule-picker";
import VisibilityPicker, { type Visibility } from "@/components/feed/post/visibility-picker";
import {
  ANONYMOUS_AFTER_PUBLISHING_PROMPT,
  ANONYMOUS_AUDIENCE_PROMPT,
  ANONYMOUS_VISIBILITIES,
  LINK_ONLY_NOTE,
  MAX_CONTENT_WARNING_LENGTH,
  CONFIRM_SENSITIVE_CODE,
  QUOTE_GONE_PROMPT,
  QUOTE_UNAVAILABLE_CODE,
  SENSITIVE_SWITCH,
  anonymousAfterPublishing,
  anonymousAudienceBody,
  anonymousConflict,
  anonymousNeedsAudience,
  chapterAllowReposts,
  modeRevealsName,
  normaliseContentWarning,
  postingSummary,
  revealNamePrompt,
  threadRevealsName,
  WRITE_OPTION_HINTS,
} from "@ostracon/shared/post-rules";
import { WRITE_MODES, WRITE_MODE_HINTS, WRITE_MODE_LABELS, isWriteMode, type WriteMode } from "@ostracon/shared/story-rules";
import { wordCount } from "@ostracon/shared/reading";
import { communityAfterLoading, communityIdToSend, storedCommunity, type CommunityName } from "@/lib/post-community";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { QuoteCard } from "@/components/feed/post/quote-card";
import { mentionText } from "@ostracon/shared/mentions";
import type { QuotedPost } from "@ostracon/shared/feeds";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { evictFromWebHot } from "@/lib/view-cache";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { ConfirmSensitiveSheet } from "@/components/feed/post/confirm-sensitive-sheet";
import {
  canSwitchAccounts,
  postAsLabel,
  postingAsLine,
  useCurrentAccount,
  type CurrentAccountValue,
} from "@/components/account/current-account";

type PostSettings = {
  allowReactions: boolean;
  allowComments: boolean;
  postNSFW: boolean;
  anonymous: boolean;
};

type SettingKey = keyof PostSettings;

type FragmentRow = Database["public"]["Tables"]["fragments"]["Row"];
type CommunityRow = Database["public"]["Tables"]["communities"]["Row"];
type Tag = Database["public"]["Tables"]["tags"]["Row"];
type Community = Database["public"]["Tables"]["communities"]["Row"];
type FragmentWithUser = FragmentRow & {
  is_anonymous?: boolean | null;
  content_warning?: string | null;
  story_id?: string | null;
  users?: {
    username: string;
    avatar_url?: string;
    id?: string;
  };
  /** The post's community, as the edit page reads it. */
  communities?: Pick<CommunityRow, "name" | "id" | "display_name"> | null;
  /** The version this edit starts from (migration 031). */
  revision?: number;
};

interface PostFormProps {
  currentUser: User;
  postId?: string;
  post?: FragmentWithUser;
  isEditing?: boolean;
  /** Ostracon+: scheduling for later (the server refuses it otherwise). */
  canSchedule?: boolean;
  /** Editing: the post's (or draft's) tags, which can be changed. */
  initialTags?: Tag[];
}

export default function PostForm({
  currentUser,
  postId,
  post,
  isEditing = false,
  canSchedule = false,
  initialTags = [],
}: PostFormProps): React.ReactElement {
  // Supabase
  const supabase = createClient();

  // Hooks
  const router = useRouter();
  const searchParams = useSearchParams();

  // Post (post_type "vent", or "thread" in a thread) or Story (a chapter).
  // There's no Thread mode (F.39): a post joins a thread with "Add to a
  // thread". A chapter being edited stays a chapter; other posts can't
  // become one. An old ?mode=thread link opens a Post.
  const editingChapter = isEditing && !!post?.story_id;
  const [mode, setMode] = useState<WriteMode>(() => {
    if (isEditing) return post?.story_id ? "story" : "vent";
    const fromUrl = searchParams.get("mode");
    return isWriteMode(fromUrl) ? fromUrl : "vent";
  });
  const [storyId, setStoryId] = useState<string | null>(
    post?.story_id ?? (isEditing ? null : searchParams.get("story")),
  );
  const [, setStory] = useState<PickedStory | null>(null);
  // Editing a draft: it can be saved again as a draft, or published.
  const editingScheduled = isEditing && !!post?.scheduled_for;
  const editingDraft = isEditing && !!post?.is_draft && !editingScheduled;
  // Already up: it can't be scheduled any more.
  const editingLive = isEditing && !post?.is_draft;
  const [savingDraft, setSavingDraft] = useState(false);

  // States
  const [postTitle, setPostTitle] = useState(post?.title || "");
  const [postContent, setPostContent] = useState(post?.content || "");
  const [selectedTags, setSelectedTags] = useState<Tag[]>(initialTags);
  const [availableTags, setAvailableTags] = useState<Tag[]>([]);
  const [availableCommunities, setAvailableCommunities] = useState<Community[]>(
    [],
  );
  const [allowReactions, setAllowReactions] = useState(
    post?.reactions_open ?? true,
  );
  const [allowComments, setAllowComments] = useState(
    post?.comments_open ?? true,
  );
  const [postNSFW, setPostNSFW] = useState(post?.is_nsfw || false);
  const [allowReposts, setAllowReposts] = useState(
    (post as { allow_reposts?: boolean } | undefined)?.allow_reposts ?? true,
  );
  // A quote post (F.23): /post/new?quote=<id>, or a draft (or post) that
  // quotes one, shown again while it's edited (F.30). "Don't quote" takes
  // it off; on a saved post that's sent as dropQuote.
  const [quoteOf, setQuoteOf] = useState<string | null>(() =>
    isEditing ? ((post as { quote_of?: string | null } | undefined)?.quote_of ?? null) : searchParams.get("quote"),
  );
  const [dropQuote, setDropQuote] = useState(false);
  const [quoted, setQuoted] = useState<QuotedPost | null>(null);
  // F.30: a change that would show the post to more people or put your name
  // on it waits for an answer ("audience": Anonymous from Followers or
  // Mutuals; a mode: an anonymous vent becoming a thread or chapter).
  const [ask, setAsk] = useState<
    | null
    | { kind: "audience" }
    | { kind: "published" }
    | { kind: "mode"; mode: WriteMode }
    | { kind: "thread"; thread: PickedThread; part: number | null }
  >(null);
  // Already up with your name on it: going anonymous asks first (F.35).
  const [wasNamed] = useState(() =>
    anonymousAfterPublishing({
      published: editingLive,
      savedAnonymous: !!post?.is_anonymous,
    }),
  );
  // Publishing found the quoted post gone: post without it, or cancel.
  const [quoteGone, setQuoteGone] = useState<null | { asDraft: boolean }>(null);
  // Sensitive (F.32): Support reactions only, out of Hot, no reposts or quotes.
  const [sensitive, setSensitive] = useState(!!(post as { is_sensitive?: boolean | null } | undefined)?.is_sensitive);
  // Crisis wording going live (409 confirm_sensitive): ask before posting (F.33).
  const [askSensitive, setAskSensitive] = useState<null | { asDraft: boolean; withoutQuote: boolean }>(null);
  const [anonymous, setAnonymous] = useState(!!post?.is_anonymous);
  const [contentWarning, setContentWarning] = useState(post?.content_warning || "");
  // The content warning switch: off sends none (the text is kept while editing).
  const [cwOn, setCwOn] = useState(!!post?.content_warning);
  const accountCtx = useCurrentAccount();
  const draftsHref = DRAFTS_PATH;
  const [customTags, setCustomTags] = useState<string[]>([]);

  // Editing starts from the post's own community, not the membership list
  // (F.35): it's sent back unless the writer picks another.
  const [selectedCommunity, setSelectedCommunity] = useState<CommunityName | null | "public">(() =>
    isEditing ? storedCommunity(post) : "public",
  );
  const communityPicked = useRef(false);
  // The version of the post this form has: a save after someone else's (or
  // another tab's) change is refused, and the words stay here.
  const [revision, setRevision] = useState(post?.revision);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  // The thread it goes in (F.39): one of yours by slug, or a new one (slug
  // null). A draft from the old Thread mode opens with its thread picked.
  const [thread, setThread] = useState<PickedThread | null>(() =>
    post?.series_slug && !post.story_id
      ? { slug: post.series_slug, title: post.series_title || post.series_slug }
      : null,
  );
  const [seriesPosition, setSeriesPosition] = useState<number | null>(
    post?.series_position ?? null,
  );
  // "More options" under the thread chip: the title and the part number.
  const [moreOpen, setMoreOpen] = useState(() => !!post?.title);
  // Write's "Drafts" link and how many there are.
  const [draftCount, setDraftCount] = useState<number | null>(null);
  const [scheduledFor, setScheduledFor] = useState<string | null>(post?.scheduled_for ?? null);
  const [visibility, setVisibility] = useState<Visibility>(
    ((post as { visibility?: Visibility } | undefined)?.visibility ?? "public"),
  );

  // Functions
  const handleDefaultSettings = (setting: SettingKey) => {
    switch (setting) {
      case "allowReactions":
        setAllowReactions(!allowReactions);
        // Only save default settings when creating new post
        if (!isEditing) {
          const fromLocalStorage = JSON.parse(
            localStorage.getItem("defaultPostSettings") || "{}",
          ) as Partial<PostSettings>;
          fromLocalStorage.allowReactions = !allowReactions;
          localStorage.setItem(
            "defaultPostSettings",
            JSON.stringify(fromLocalStorage),
          );
        }
        break;
      case "allowComments":
        // Per post; new posts always start with comments on.
        setAllowComments(!allowComments);
        break;
      case "anonymous": {
        // Not remembered between posts: anonymous is a choice each time.
        // From Followers or Mutuals the writer picks Public or Link only
        // first; nothing changes until they do (F.30).
        const next = !anonymous;
        if (next && anonymousNeedsAudience(visibility)) {
          setAsk({ kind: "audience" });
          break;
        }
        if (next && wasNamed) {
          setAsk({ kind: "published" });
          break;
        }
        setAnonymous(next);
        if (next) {
          setThread(null);
          setSeriesPosition(null);
        }
        break;
      }
      case "postNSFW":
        setPostNSFW(!postNSFW);
        if (!isEditing) {
          const fromLocalStorage = JSON.parse(
            localStorage.getItem("defaultPostSettings") || "{}",
          ) as Partial<PostSettings>;
          fromLocalStorage.postNSFW = !postNSFW;
          localStorage.setItem(
            "defaultPostSettings",
            JSON.stringify(fromLocalStorage),
          );
        }
        break;
      default:
        break;
    }
  };

  const handleEditorContentChange = (htmlContent: string) => {
    setPostContent(htmlContent);
  };

  const handleCommunityChange = (
    community: CommunityName | null | "public",
  ) => {
    communityPicked.current = true;
    setSelectedCommunity(community);
  };

  /**
   * Picking a thread in the sheet. While Anonymous is on, it asks first:
   * threads show your name (F.30's question, never a silent change).
   */
  const pickThread = (next: PickedThread | null, nextPart: number | null) => {
    const sameThread = !!next?.slug && next.slug === thread?.slug;
    // Back to its own thread: keeps its own part number.
    const part = next ? (sameThread ? seriesPosition : nextPart) : null;
    if (next && threadRevealsName(anonymous && mode === "vent", true)) {
      setAsk({ kind: "thread", thread: next, part });
      return;
    }
    setThread(next);
    setSeriesPosition(part);
    setError(null);
  };

  /**
   * Publish (or save the edit), or with `asDraft` keep it as a draft on the
   * server: it shows in Drafts on the web and in the app.
   * Publishing a draft takes it off that list. `answer` is the writer's
   * choice in the "heavy one" sheet (409 confirm_sensitive).
   */
  const submitPost = async (
    asDraft = false,
    withoutQuote = false,
    answer: "sensitive" | "as_is" | null = null,
  ) => {
    if (postContent.trim().length === 0) {
      return;
    }
    const keepQuote = withoutQuote ? null : quoteOf;
    // Sent every time; "Post as is" also says the writer was asked.
    const isSensitive = answer === "sensitive" ? true : sensitive;
    const sensitiveConfirmed = answer === "as_is";
    const droppingQuote = withoutQuote || dropQuote;

    const cw = normaliseContentWarning(cwOn ? contentWarning : "");
    if (!cw.ok) {
      setError(cw.error);
      return;
    }
    const isStory = mode === "story";
    // A post's thread: one of yours by slug, or a new one by its name.
    const inThread = !isStory && thread ? thread : null;
    const seriesFields = {
      seriesSlug: inThread?.slug ?? null,
      seriesTitle: inThread && !inThread.slug ? inThread.title : null,
      seriesPosition: inThread ? seriesPosition : null,
    };
    if (isStory && !storyId) {
      setError("Pick a story for this chapter, or start a new one");
      return;
    }
    const conflict = anonymousConflict({
      isAnonymous: anonymous && mode === "vent",
      visibility,
      seriesTitle: inThread?.title ?? null,
    });
    if (conflict) {
      setError(conflict);
      return;
    }

    setIsSubmitting(true);
    setSavingDraft(asDraft);
    setError(null);

    const communityId = isStory ? "" : communityIdToSend(selectedCommunity);

    try {
      if (isEditing && postId) {
        const result = await updateFragment(postId, {
          title: postTitle || "",
          content: postContent,
          commentsOpen: allowComments,
          reactionsOpen: allowReactions,
          isNsfw: postNSFW,
          // A published post stays published; a draft stays one only when saved as one.
          isDraft: editingDraft && asDraft,
          communityId,
          revision,
          ...seriesFields,
          // Its own time keeps it scheduled; none puts it up now.
          scheduledFor: editingLive ? undefined : scheduledFor,
          visibility,
          isAnonymous: anonymous && mode === "vent",
          contentWarning: isStory ? null : cw.value,
          allowReposts,
          isSensitive,
          sensitiveConfirmed,
          // A draft's quote stays unless it was taken off.
          dropQuote: droppingQuote,
          // The tags as they stand now replace the post's (F.21).
          tagIds: selectedTags.map((tag) => tag.id),
          customTags,
        });

        if (!result.success) {
          if (result.code === QUOTE_UNAVAILABLE_CODE) {
            setQuoteGone({ asDraft });
            return;
          }
          if (result.code === CONFIRM_SENSITIVE_CODE) {
            setAskSensitive({ asDraft, withoutQuote });
            return;
          }
          // Saved, but its tags weren't: trying again starts from that save.
          if (result.revision) setRevision(result.revision);
          throw new Error(result.error || "Failed to update post");
        }

        // Sensitive posts are never in Hot.
        if (isSensitive) evictFromWebHot(postId);

        if (asDraft) {
          router.push(draftsHref);
          router.refresh();
          return;
        }

        if (isStory && storyId) {
          router.push(`/story/${storyId}`);
        } else if (communityId) {
          const { data: communityData } = await supabase
            .from("communities")
            .select("name")
            .eq("id", communityId)
            .single();

          if (communityData?.name) {
            router.push(`/connect/${communityData.name}`);
          } else {
            router.push(`/post/${postId}`);
          }
        } else {
          router.push(`/post/${postId}`);
        }
      } else {
        const result = await createFragment({
          title: postTitle || "",
          content: postContent,
          commentsOpen: allowComments,
          reactionsOpen: allowReactions,
          isNsfw: postNSFW,
          isDraft: asDraft,
          communityId,
          tagIds: selectedTags.map((tag) => tag.id),
          customTags,
          ...seriesFields,
          storyId: isStory ? storyId : null,
          scheduledFor,
          visibility,
          isAnonymous: anonymous && mode === "vent",
          contentWarning: isStory ? null : cw.value,
          allowReposts,
          isSensitive,
          sensitiveConfirmed,
          quoteOf: isStory ? null : keepQuote,
        });

        if (!result.success) {
          if (result.code === QUOTE_UNAVAILABLE_CODE) {
            setQuoteGone({ asDraft });
            return;
          }
          if (result.code === CONFIRM_SENSITIVE_CODE) {
            setAskSensitive({ asDraft, withoutQuote });
            return;
          }
          throw new Error(result.error || "Failed to create post");
        }

        if (asDraft) {
          router.push(draftsHref);
          router.refresh();
          return;
        }

        if (isStory && storyId) {
          router.push(`/story/${storyId}`);
        } else if (communityId) {
          const { data: communityData } = await supabase
            .from("communities")
            .select("name")
            .eq("id", communityId)
            .single();

          if (communityData?.name) {
            router.push(`/connect/${communityData.name}`);
          } else {
            router.push(`/explore`);
          }
        } else {
          router.push(`/explore`);
        }
      }

      router.refresh();
    } catch (error) {
      setError(
        typeof error === "object" && error !== null && "message" in error
          ? String(error.message)
          : `Failed to ${isEditing ? "update" : "submit"} post.`,
      );
    } finally {
      setIsSubmitting(false);
      setSavingDraft(false);
    }
  };

  const deletePost = async () => {
    if (!isEditing || !postId) return;

    setIsDeleting(true);
    setError(null);

    try {
      const result = await deleteFragment(postId);

      if (!result.success) {
        throw new Error(result.error || "Failed to delete post");
      }

      // A deleted draft: back to Drafts; a post: to Explore.
      router.push(editingDraft ? draftsHref : "/explore");
      router.refresh();
    } catch (error) {
      console.error("Failed to delete post:", error);
      setError(
        typeof error === "object" && error !== null && "message" in error
          ? String(error.message)
          : "Failed to delete post.",
      );
      setShowDeleteConfirm(false);
    } finally {
      setIsDeleting(false);
    }
  };

  // Load default settings for new posts (localStorage is only there after mount).
  useEffect(() => {
    if (!isEditing) {
      /* eslint-disable react-hooks/set-state-in-effect -- read once after mount */
      const checkLocalStorage = localStorage.getItem("defaultPostSettings");

      if (checkLocalStorage) {
        const fromLocalStorage = JSON.parse(checkLocalStorage);

        setAllowReactions(fromLocalStorage["allowReactions"] ?? true);
        // Comments start on for every new post.
        setPostNSFW(fromLocalStorage["postNSFW"] ?? false);
      } else {
        localStorage.setItem(
          "defaultPostSettings",
          JSON.stringify({
            allowReactions: true,
            allowComments: true,
            postNSFW: false,
          }),
        );
      }
      /* eslint-enable react-hooks/set-state-in-effect */
    }
  }, [isEditing]);

  // Write's "Drafts" link: how many you have (posts and chapters, not scheduled).
  useEffect(() => {
    let live = true;
    supabase
      .from("fragments")
      .select("id", { count: "exact", head: true })
      .eq("user_id", currentUser.id)
      .eq("is_draft", true)
      .is("scheduled_for", null)
      .is("deleted_at", null)
      .then(({ count, error }) => {
        if (live && !error && typeof count === "number") setDraftCount(count);
      });
    return () => {
      live = false;
    };
  }, [supabase, currentUser.id]);

  // "Add part N" (F.39): /post/new?thread=<slug>&part=N opens with that
  // thread picked and the part set.
  useEffect(() => {
    if (isEditing) return;
    const slug = searchParams.get("thread");
    if (!slug) return;
    const fromUrl = Number.parseInt(searchParams.get("part") ?? "", 10);
    let live = true;
    listMyThreadsAction().then((list) => {
      const t = list.find((x) => x.slug === slug);
      if (!live || !t) return;
      setThread({ slug: t.slug, title: t.title });
      setSeriesPosition(Number.isFinite(fromUrl) && fromUrl > 0 ? Math.min(fromUrl, 9999) : t.nextPart);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once on load
  }, [isEditing]);

  // The post being quoted, shown under the text as readers will see it.
  useEffect(() => {
    if (!quoteOf) return;
    let cancelled = false;
    supabase
      .from("fragments")
      .select("id, title, content, published_at, content_warning, is_nsfw, user_id, is_anonymous, profiles:user_id (id, username, display_name, avatar_url)")
      .eq("id", quoteOf)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        const author = data?.profiles as unknown as
          | { id: string; username: string; display_name: string | null; avatar_url: string | null }
          | null;
        setQuoted(
          data && author && !data.is_anonymous
            ? {
                id: data.id,
                available: true,
                author: { id: author.id, username: author.username, displayName: author.display_name, avatarUrl: author.avatar_url },
                title: data.title || null,
                excerpt: mentionText(data.content ?? "").slice(0, 400),
                publishedAt: data.published_at,
                contentWarning: data.content_warning,
                isNsfw: !!data.is_nsfw,
              }
            : { id: quoteOf, available: false },
        );
      });
    return () => {
      cancelled = true;
    };
  }, [quoteOf, supabase]);

  useEffect(() => {
    async function fetchAvailableTags() {
      const { data: tags, error } = await supabase.from("tags").select();

      if (tags) setAvailableTags(tags);
    }

    fetchAvailableTags();
  }, [supabase]);

  useEffect(() => {
    async function fetchCommunities() {
      try {
        // Optional: Add a loading state
        const { data: membershipData, error: membershipError } = await supabase
          .from("community_members")
          .select("community_id")
          .eq("user_id", currentUser.id);

        if (membershipError) {
          console.error(
            "Error fetching community memberships:",
            membershipError,
          );
          setAvailableCommunities([]); // Ensure UI updates even on error
          return;
        }

        // Extract community IDs, use optional chaining
        const communityIds =
          membershipData?.map((membership) => membership.community_id) ?? [];

        if (communityIds.length === 0) {
          setAvailableCommunities([]);
          return;
        }

        const { data: communityData, error: communityError } = await supabase
          .from("communities")
          .select("*")
          .in("id", communityIds);

        if (communityError) {
          console.error("Error fetching community details:", communityError);
          setAvailableCommunities([]);
          return;
        }

        setAvailableCommunities(communityData ?? []);
        // "Post to [community]" from a community page: ?community=<id or name>.
        setSelectedCommunity((current) =>
          communityAfterLoading({
            current,
            isEditing,
            picked: communityPicked.current,
            fromUrl: searchParams.get("community"),
            loaded: communityData ?? [],
          }),
        );
      } catch (error) {
        console.error("Unexpected error fetching communities:", error);
        setAvailableCommunities([]);
      }
    }

    fetchCommunities();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per user; the URL is read on load
  }, [supabase, currentUser.id]);

  // Who this posts as: the Post button's accessible name and the chip.
  const postsAnonymously = anonymous && mode === "vent";
  const verb = editingLive || (editingScheduled && scheduledFor) ? "Save" : scheduledFor ? "Schedule" : "Post";
  // "Save draft": new posts, and drafts being carried on (not published posts).
  const canSaveDraft = !isEditing || editingDraft;
  const postLabel = postAsLabel(accountCtx.account?.username ?? null, postsAnonymously, verb);
  const words = wordCount(postContent);
  const ready =
    postContent.trim().length > 0 && !isSubmitting && !isDeleting;
  // Unsaved words: closing (or opening Drafts) asks first (Save draft /
  // Discard / Keep writing).
  const dirty =
    !isSubmitting &&
    (postContent !== (post?.content || "") || postTitle !== (post?.title || "")) &&
    (postContent.replace(/<[^>]*>/g, "").trim().length > 0 || postTitle.trim().length > 0 || isEditing);
  const [closeAsk, setCloseAsk] = useState(false);
  // Where Discard goes: back, or to Drafts (the header's link).
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  function leave() {
    setCloseAsk(false);
    if (leaveTo) router.push(leaveTo);
    else if (window.history.length > 1) router.back();
    else router.push("/explore");
  }
  function requestClose() {
    setLeaveTo(null);
    if (dirty) setCloseAsk(true);
    else leave();
  }
  // A chapter stays a chapter; a post can't become one.
  const modeOptions = WRITE_MODES.filter((m) =>
    editingChapter ? m === "story" : isEditing ? m !== "story" : true,
  ).map((m) => ({ value: m, label: WRITE_MODE_LABELS[m] }));

  return (
    <div className="flex flex-grow flex-col">
      {/* Not a <form>: the pickers and editor toolbar hold plain buttons. */}
      <section
        aria-label={isEditing ? "Edit post" : "Write"}
        data-full-screen
        className="-mx-gutter -mt-2 flex flex-grow flex-col overflow-clip bg-sheet md:-mx-6 lg:mx-0 lg:mt-0 lg:rounded-card-lg lg:border lg:border-rule lg:shadow-raised"
      >
        {/* Header (Write.dc.html): close, Post / Story, and the send
            icon. On phones Write is full screen (no TopBar or bottom nav:
            src/lib/shell.ts), so the header sits at the very top. */}
        <header className="sticky top-0 z-20 grid grid-cols-[2.75rem_1fr_2.75rem] items-center gap-2 border-b border-sand bg-sheet px-3 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] lg:pt-2.5">
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close"
            className="press grid size-11 shrink-0 place-items-center rounded-full text-ink hover:bg-sand"
          >
            <IconX size={22} aria-hidden="true" />
          </button>

          <div className="flex justify-center">
            {modeOptions.length > 1 ? (
              <SegmentedControl
                ariaLabel="What are you writing?"
                size="sm"
                className="gap-0.5 bg-transparent p-0"
                value={mode}
                options={modeOptions}
                onChange={(m) => {
                  // An anonymous vent becoming a thread or chapter would
                  // show your name: ask first (F.30).
                  if (modeRevealsName(anonymous, mode, m)) {
                    setAsk({ kind: "mode", mode: m });
                    return;
                  }
                  setMode(m);
                  setError(null);
                }}
              />
            ) : (
              <span className="text-ui font-medium">{WRITE_MODE_LABELS[mode]}</span>
            )}
          </div>

          <SendButton
            type="button"
            onClick={() => ready && submitPost(false)}
            disabled={!ready}
            loading={isSubmitting && !savingDraft}
            aria-label={postLabel}
            title={postLabel}
          />
          <div className="col-span-3 -mt-1 flex min-w-0 items-center justify-between gap-3">
            {/* Your drafts, with how many (F.39). Unsaved words ask first. */}
            <Link
              href={DRAFTS_PATH}
              onClick={(e) => {
                if (!dirty) return;
                e.preventDefault();
                setLeaveTo(DRAFTS_PATH);
                setCloseAsk(true);
              }}
              className="press tap-extend inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-pill px-2 text-ui-sm font-medium text-ink hover:bg-sand"
            >
              <IconNotes size={16} aria-hidden="true" className="text-pencil" />
              {DRAFTS_LINK}
              {draftCount ? (
                <span className="rounded-pill bg-sand px-1.5 text-ui-xs tabular-nums text-pencil">{draftCount}</span>
              ) : null}
            </Link>
            {/* Who it's from and who can see it, beside Send (F.30). */}
            <p className="min-w-0 truncate text-right text-ui-xs font-medium text-pencil" aria-live="polite">
              {postingSummary({ username: accountCtx.account?.username, anonymous: postsAnonymously, visibility })}
            </p>
          </div>
        </header>

        <div className="flex flex-grow flex-col gap-3.5 px-gutter pb-3 pt-5 sm:px-[22px]">
          {/* What the picked mode is for: "Share an update or vent" under Post (F.31). */}
          <p className="-mt-2 text-ui-sm text-pencil" aria-live="polite">
            {WRITE_MODE_HINTS[mode]}
          </p>

          {mode === "story" && (
            <section className="flex flex-col gap-2">
              <StoryPicker
                storyId={storyId}
                locked={editingChapter}
                onChange={(picked) => {
                  setStory(picked);
                  setStoryId(picked?.id ?? null);
                  // A new chapter starts at the previous chapter's "Allow
                  // reposts" (on for the first): F.31. Saved chapters and
                  // drafts keep their own.
                  if (!isEditing && picked) {
                    setAllowReposts(chapterAllowReposts(undefined, picked.lastChapterAllowsReposts));
                  }
                }}
              />
            </section>
          )}

          <PostingAsChip ctx={accountCtx} anonymous={postsAnonymously} />

          {mode === "story" && (
            <label className="flex flex-col">
              <span className="sr-only">Chapter title</span>
              <input
                type="text"
                value={postTitle || ""}
                onChange={(e) => setPostTitle(e.target.value)}
                placeholder="Chapter title"
                className="border-0 bg-transparent p-0 font-reading text-h2 font-medium text-ink placeholder:text-pencil/70 focus-visible:outline-none"
              />
            </label>
          )}

          <div className="relative flex min-h-[280px] grow flex-col">
            <PostEditor
              onChange={handleEditorContentChange}
              initialContent={postContent}
              placeholder={mode === "vent" ? "What's on your mind?" : "Begin the chapter…"}
            />
          </div>
          {quoteOf && mode !== "story" && quoted && (
            <section aria-label="Quoting" className="flex flex-col gap-1.5">
              <span className="flex items-center justify-between text-ui-xs text-pencil">
                Quoting
                <button
                  type="button"
                  onClick={() => {
                    setQuoteOf(null);
                    setQuoted(null);
                    if (isEditing) setDropQuote(true);
                  }}
                  className="press tap-extend inline-flex min-h-9 items-center gap-1 rounded-pill px-2 text-ui-xs font-medium text-ink hover:bg-sand"
                >
                  <IconX size={14} aria-hidden="true" />
                  Don&apos;t quote
                </button>
              </span>
              <QuoteCard quote={quoted} />
            </section>
          )}
          <span className="self-end text-ui-xs tabular-nums text-pencil" aria-live="off">
            {words} {words === 1 ? "word" : "words"}
          </span>

          {/* Under the text (F.39): Add to a thread, then More options
              (the title and the part number), collapsed. */}
          {mode === "vent" && (
            <section aria-label="Thread and title" className="flex flex-col gap-2">
              <ThreadPicker value={thread} part={seriesPosition} onPick={pickThread} />
              <button
                type="button"
                onClick={() => setMoreOpen((o) => !o)}
                aria-expanded={moreOpen}
                aria-controls="write-more-options"
                className="press tap-extend inline-flex min-h-9 items-center gap-1 self-start rounded-pill px-1 text-ui-sm font-medium text-pencil hover:text-ink"
              >
                {THREAD_PICKER_TEXT.moreOptions}
                <IconChevronDown
                  size={16}
                  aria-hidden="true"
                  className={cn("transition-transform duration-180", moreOpen && "rotate-180")}
                />
              </button>
              {moreOpen && (
                <div id="write-more-options" className="flex flex-col gap-3 rounded-card border border-rule bg-paper p-3">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-ui-sm font-medium">{THREAD_PICKER_TEXT.postTitle}</span>
                    <Input
                      type="text"
                      value={postTitle || ""}
                      onChange={(e) => setPostTitle(e.target.value)}
                      maxLength={300}
                    />
                  </label>
                  {thread && (
                    <label className="flex flex-col gap-1.5">
                      <span className="text-ui-sm font-medium">{THREAD_PICKER_TEXT.part}</span>
                      <Input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={9999}
                        value={seriesPosition ?? ""}
                        onChange={(e) => {
                          const v = Number.parseInt(e.target.value, 10);
                          setSeriesPosition(Number.isFinite(v) && v > 0 ? Math.min(v, 9999) : null);
                        }}
                        className="w-28"
                      />
                    </label>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Where it goes and when */}
          <section aria-label="Where and when" className="flex flex-wrap items-center gap-2">
            {mode !== "story" && (
              <CommunitySelector
                communities={availableCommunities}
                selectedCommunity={selectedCommunity}
                onChange={handleCommunityChange}
              />
            )}
            <VisibilityPicker
              value={visibility}
              onChange={setVisibility}
              only={postsAnonymously ? ANONYMOUS_VISIBILITIES : undefined}
            />
            {/* A post scheduled while supporting keeps its picker when edited. */}
            {!editingLive && (canSchedule || editingScheduled || scheduledFor) && (
              <SchedulePicker scheduledFor={scheduledFor} onChange={setScheduledFor} />
            )}
            {visibility === "ghost" && <p className="basis-full text-ui-xs text-pencil">{LINK_ONLY_NOTE}</p>}
          </section>

          <TagSelector
            availableTags={availableTags}
            selectedTags={selectedTags}
            customTags={customTags}
            onCustomTagsChange={setCustomTags}
            onTagAdd={(tag) => {
              if (!selectedTags.some((existing) => existing.id === tag.id)) {
                setSelectedTags([...selectedTags, tag]);
              }
            }}
            onTagRemove={(tag: string) => {
              setSelectedTags(selectedTags.filter((existing) => existing.id !== tag));
            }}
          />
        </div>

        {/* Options (Write.dc.html): switches with a line saying what each does */}
        <section
          aria-label="Post options"
          className="flex flex-col gap-0.5 border-t border-sand bg-paper px-4 pb-5 pt-3"
        >
          {mode === "vent" && (
            <OptionRow
              id="opt-anonymous"
              label="Post anonymously"
              hint={WRITE_OPTION_HINTS.anonymous}
              checked={anonymous}
              onChange={() => handleDefaultSettings("anonymous")}
            />
          )}
          <OptionRow
            id="opt-comments"
            label="Allow comments"
            hint={allowComments ? WRITE_OPTION_HINTS.commentsOn : WRITE_OPTION_HINTS.commentsOff}
            checked={allowComments}
            onChange={() => handleDefaultSettings("allowComments")}
          />
          {/* Reposts: public posts with a name only (F.23). */}
          {visibility === "public" && !postsAnonymously && (
            <OptionRow
              id="opt-reposts"
              label="Allow reposts"
              hint={allowReposts ? WRITE_OPTION_HINTS.repostsOn : WRITE_OPTION_HINTS.repostsOff}
              checked={allowReposts}
              onChange={() => setAllowReposts(!allowReposts)}
            />
          )}
          <OptionRow
            id="opt-reactions"
            label="Allow reactions"
            hint={allowReactions ? WRITE_OPTION_HINTS.reactionsOn : WRITE_OPTION_HINTS.reactionsOff}
            checked={allowReactions}
            onChange={() => handleDefaultSettings("allowReactions")}
          />
          {/* A chapter takes its story's content warning and NSFW flag; Sensitive is its own. */}
          {mode === "story" && <SensitiveRow checked={sensitive} onChange={() => setSensitive(!sensitive)} />}
          {mode !== "story" && (
            <>
              <OptionRow
                id="opt-cw"
                label="Content warning"
                hint={cwOn ? WRITE_OPTION_HINTS.cwOn : WRITE_OPTION_HINTS.cwOff}
                checked={cwOn}
                onChange={() => setCwOn(!cwOn)}
              />
              {cwOn && (
                <div className="flex items-center gap-2 pb-2 pl-1">
                  <label htmlFor="content-warning" className="sr-only">
                    Content warning, for example grief or self-harm
                  </label>
                  <Input
                    id="content-warning"
                    value={contentWarning}
                    onChange={(e) => setContentWarning(e.target.value)}
                    maxLength={MAX_CONTENT_WARNING_LENGTH}
                    placeholder={WRITE_OPTION_HINTS.cwPlaceholder}
                    autoFocus={!contentWarning}
                  />
                  <span className="shrink-0 text-ui-xs tabular-nums text-pencil">
                    {[...contentWarning].length}/{MAX_CONTENT_WARNING_LENGTH}
                  </span>
                </div>
              )}
              <SensitiveRow checked={sensitive} onChange={() => setSensitive(!sensitive)} />
              <OptionRow
                id="opt-nsfw"
                label="NSFW"
                hint={WRITE_OPTION_HINTS.nsfw}
                checked={postNSFW}
                onChange={() => handleDefaultSettings("postNSFW")}
              />
            </>
          )}

          {error && (
            <p role="alert" className="px-1 pt-2 text-ui text-destructive">
              {error}
            </p>
          )}

          {isEditing && (
            <Button
              variant="ghost"
              size="sm"
              className="mt-3 self-start text-destructive"
              onClick={() => setShowDeleteConfirm(true)}
              disabled={isSubmitting || isDeleting}
            >
              <IconTrash aria-hidden="true" />
              {editingDraft ? "Delete draft" : "Delete post"}
            </Button>
          )}
        </section>
      </section>

      <Sheet open={closeAsk} onOpenChange={setCloseAsk}>
        <SheetContent
          title={editingDraft ? "Save your changes?" : canSaveDraft ? "Save this as a draft?" : "Discard your changes?"}
          description={
            editingDraft
              ? "Your draft keeps what it had unless you save."
              : canSaveDraft
                ? "Find it under Drafts, here and in the app."
                : "Your post stays as it was."
          }
        >
          <div className="flex flex-col gap-2 px-gutter pb-4 sm:px-6 sm:pb-6">
            {canSaveDraft && (
              <Button
                block
                disabled={!ready}
                loading={isSubmitting && savingDraft}
                onClick={() => {
                  setCloseAsk(false);
                  void submitPost(true);
                }}
              >
                Save draft
              </Button>
            )}
            <Button block variant="secondary" className="text-destructive" onClick={leave}>
              Discard
            </Button>
            <Button block variant="ghost" onClick={() => setCloseAsk(false)}>
              {canSaveDraft ? "Keep writing" : "Keep editing"}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Anonymous from Followers or Mutuals: nothing changes until they pick (F.30). */}
      <Sheet open={ask?.kind === "audience"} onOpenChange={(open) => !open && setAsk(null)}>
        <SheetContent title={ANONYMOUS_AUDIENCE_PROMPT.title} description={anonymousAudienceBody(wasNamed)}>
          <div className="flex flex-col gap-2 px-gutter pb-4 sm:px-6 sm:pb-6">
            {(
              [
                ["public", ANONYMOUS_AUDIENCE_PROMPT.public],
                ["ghost", ANONYMOUS_AUDIENCE_PROMPT.linkOnly],
              ] as const
            ).map(([value, label], i) => (
              <Button
                key={value}
                block
                variant={i === 0 ? "primary" : "secondary"}
                onClick={() => {
                  setAsk(null);
                  setVisibility(value);
                  setAnonymous(true);
                  setThread(null);
                  setSeriesPosition(null);
                }}
              >
                {label}
              </Button>
            ))}
            <p className="text-ui-xs text-pencil">{LINK_ONLY_NOTE}</p>
            <Button block variant="ghost" onClick={() => setAsk(null)}>
              {ANONYMOUS_AUDIENCE_PROMPT.cancel}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* A published post with your name going anonymous: what that can't undo. */}
      <Sheet open={ask?.kind === "published"} onOpenChange={(open) => !open && setAsk(null)}>
        <SheetContent
          title={ANONYMOUS_AFTER_PUBLISHING_PROMPT.title}
          description={ANONYMOUS_AFTER_PUBLISHING_PROMPT.body}
        >
          <div className="flex flex-col gap-2 px-gutter pb-4 sm:px-6 sm:pb-6">
            <Button
              block
              onClick={() => {
                setAsk(null);
                setAnonymous(true);
                setThread(null);
                setSeriesPosition(null);
              }}
            >
              {ANONYMOUS_AFTER_PUBLISHING_PROMPT.confirm}
            </Button>
            <Button block variant="ghost" onClick={() => setAsk(null)}>
              {ANONYMOUS_AFTER_PUBLISHING_PROMPT.cancel}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* An anonymous post becoming a chapter, or picking a thread: the name never comes back silently. */}
      <Sheet open={ask?.kind === "mode" || ask?.kind === "thread"} onOpenChange={(open) => !open && setAsk(null)}>
        <SheetContent
          title={revealNamePrompt(accountCtx.account?.username).title}
          description={revealNamePrompt(accountCtx.account?.username).body}
        >
          <div className="flex flex-col gap-2 px-gutter pb-4 sm:px-6 sm:pb-6">
            <Button
              block
              onClick={() => {
                if (ask?.kind === "mode") {
                  setMode(ask.mode);
                  setAnonymous(false);
                  setError(null);
                }
                if (ask?.kind === "thread") {
                  setThread(ask.thread);
                  setSeriesPosition(ask.part);
                  setAnonymous(false);
                  setError(null);
                }
                setAsk(null);
              }}
            >
              {revealNamePrompt(accountCtx.account?.username).confirm}
            </Button>
            <Button block variant="ghost" onClick={() => setAsk(null)}>
              {revealNamePrompt(accountCtx.account?.username).cancel}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Publishing found the quoted post gone (F.30). */}
      <Sheet open={!!quoteGone} onOpenChange={(open) => !open && setQuoteGone(null)}>
        <SheetContent title={QUOTE_GONE_PROMPT.title} description={QUOTE_GONE_PROMPT.body}>
          <div className="flex flex-col gap-2 px-gutter pb-4 sm:px-6 sm:pb-6">
            <Button
              block
              loading={isSubmitting}
              onClick={() => {
                const asDraft = !!quoteGone?.asDraft;
                setQuoteGone(null);
                setQuoteOf(null);
                setQuoted(null);
                if (isEditing) setDropQuote(true);
                void submitPost(asDraft, true);
              }}
            >
              {QUOTE_GONE_PROMPT.confirm}
            </Button>
            <Button block variant="ghost" onClick={() => setQuoteGone(null)}>
              {QUOTE_GONE_PROMPT.cancel}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Crisis wording going live: mark it sensitive, post as is, or keep writing (F.33). */}
      <ConfirmSensitiveSheet
        open={!!askSensitive}
        busy={isSubmitting}
        onKeepWriting={() => setAskSensitive(null)}
        onAnswer={(answer) => {
          const pending = askSensitive;
          setAskSensitive(null);
          if (answer === "sensitive") setSensitive(true);
          void submitPost(!!pending?.asDraft, !!pending?.withoutQuote, answer);
        }}
      />

      <ConfirmDialog
        open={showDeleteConfirm}
        onOpenChange={setShowDeleteConfirm}
        title={editingDraft ? "Delete this draft?" : "Delete this post?"}
        description={
          editingDraft
            ? "It's gone from the web and the app. This can't be undone."
            : "It's removed for everyone. This can't be undone."
        }
        confirmLabel="Delete"
        variant="destructive"
        isLoading={isDeleting}
        onConfirm={deletePost}
      />
    </div>
  );
}

/** Sensitive (F.33): directly under Content warning, on every post type and on chapters. */
function SensitiveRow({ checked, onChange }: { checked: boolean; onChange: () => void }) {
  return (
    <OptionRow
      id="opt-sensitive"
      label={SENSITIVE_SWITCH.label}
      hint={SENSITIVE_SWITCH.description}
      checked={checked}
      onChange={onChange}
    />
  );
}

/** One option switch with its label and a line saying what it does. */
function OptionRow({
  id,
  label,
  hint,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 px-1">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span id={`${id}-label`} className="text-ui-lg font-medium">
          {label}
        </span>
        <span id={`${id}-hint`} className="text-ui-xs text-pencil">
          {hint}
        </span>
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onChange}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-hint`}
      />
    </div>
  );
}

/**
 * "Who am I posting as" (DESIGN.md), above the text: your avatar and handle,
 * or "Anonymous · only you and staff know". With other accounts signed in
 * (E.5) it opens the switcher.
 */
function PostingAsChip({ ctx, anonymous }: { ctx: CurrentAccountValue; anonymous: boolean }) {
  const { account } = ctx;
  const switchable = canSwitchAccounts(ctx) && !anonymous;
  // "Sal Marin" over "@saltandsignal · tap to switch account" (Write.dc.html).
  const line = postingAsLine(account?.username, anonymous, switchable, account?.displayName);
  const chipClass =
    "flex min-h-tap items-center gap-2.5 self-start rounded-pill border border-rule bg-paper py-1 pl-1 pr-3 text-left text-ui";

  const body = (
    <>
      {anonymous ? (
        <span aria-hidden="true" className="grid size-[34px] place-items-center rounded-full bg-ink text-paper">
          <IconMask size={18} />
        </span>
      ) : (
        <Avatar src={account?.avatarUrl} name={account?.username || "You"} size="sm" className="size-[34px]" />
      )}
      <span className="flex flex-col leading-tight">
        <span className="font-semibold">{line.name}</span>
        <span className="text-ui-xs text-pencil">{line.detail}</span>
      </span>
    </>
  );

  if (!switchable) {
    return (
      <p className={chipClass} aria-label={anonymous ? "Posting anonymously" : `Posting as ${line.name}`}>
        {body}
      </p>
    );
  }

  return (
    <Menu>
      <MenuTrigger className={cn(chipClass, "press hover:bg-sand")} aria-label="Choose which account to post as">
        {body}
        <IconChevronDown size={16} className="text-pencil" aria-hidden="true" />
      </MenuTrigger>
      <MenuContent align="start">
        <MenuLabel>Post as</MenuLabel>
        {ctx.otherAccounts.map((a) => (
          <MenuItem
            key={a.id}
            icon={<Avatar src={a.avatarUrl} name={a.username} size="sm" />}
            onSelect={() => ctx.switchAccount?.(a.id)}
          >
            @{a.username}
          </MenuItem>
        ))}
        {ctx.addAccount && <MenuItem onSelect={ctx.addAccount}>Add another account</MenuItem>}
      </MenuContent>
    </Menu>
  );
}

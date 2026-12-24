/**
 * The Write screen's rules: what can be posted, and the request body for
 * POST /api/posts or POST /api/stories/:id/chapters (api.md). Pure.
 */
import { htmlToMarkdown, markdownToHtml } from "./rich-text.ts";
import type { DraftDetail } from "@ostracon/shared/profile-tabs";
import {
  VISIBILITY_OPTIONS as SHARED_VISIBILITY_OPTIONS,
  anonymousConflict,
  anonymousNeedsAudience,
  audienceLabel,
  chapterAllowReposts,
  normaliseContentWarning,
  type PostVisibility,
} from "@ostracon/shared/post-rules";
import { checkCustomTag } from "@ostracon/shared/blocked-tags";
import { postingAsLine } from "@ostracon/shared/posting-as";
import { WRITE_MODES, type WriteMode } from "@ostracon/shared/story-rules";

export type Visibility = PostVisibility;

/** Who can see it: the same list and words as the website (F.30). */
export const VISIBILITY_OPTIONS = SHARED_VISIBILITY_OPTIONS;

/**
 * The composer's one chip (F.38): who it's from and who can see it,
 * "MadStone · Public" ("Anonymous · Link only"). The name is the display
 * name, or the @handle without one. Tapping it opens the account and the
 * audience together.
 */
export function postingChipLabel(opts: {
  username: string | null | undefined;
  displayName?: string | null;
  anonymous: boolean;
  visibility: string | null | undefined;
}): string {
  const { name } = postingAsLine(opts.username, opts.anonymous, false, opts.displayName);
  return `${name} · ${audienceLabel(opts.visibility)}`;
}

export const MAX_POST_TITLE = 300;
export const MAX_POST_TEXT = 50_000;
export const MAX_TAGS = 20;

export type Draft = {
  mode: WriteMode;
  title: string;
  text: string;
  anonymous: boolean;
  commentsOpen: boolean;
  /** "Allow reactions" (on by default). */
  reactionsOpen: boolean;
  contentWarning: string;
  isNsfw: boolean;
  visibility: Visibility;
  communityId: string | null;
  /**
   * The thread it goes in (F.39: "Add to a thread"; there's no Thread
   * mode). Empty: not in one. With threadSlug it joins that thread of
   * yours; without, it starts a new thread with this name.
   */
  threadTitle: string;
  /** One of your threads, picked (null: a new thread, or none). */
  threadSlug: string | null;
  /** Its part number ("More options"; filled in with the thread's next part). */
  threadPosition: number | null;
  /** Story mode: the story the chapter goes in. */
  storyId: string | null;
  tags: string[];
  /** ISO time to publish later, or null for now. */
  scheduledFor: string | null;
  /** "Allow reposts" (on by default; only public, named posts can be reposted). */
  allowReposts: boolean;
  /** A quote post: the post it quotes. Kept in a saved draft (and an edit). */
  quoteOf: string | null;
  /** The writer took a saved draft's quote off (withoutQuote): sent as quoteOf: null. */
  dropQuote?: boolean;
  /**
   * "Sensitive" (F.33): support reactions only, kept out of Hot, no reposts
   * or quotes. Off by default; sent every time, chapters included.
   */
  isSensitive: boolean;
  /**
   * A saved draft or a published post: the version this started from
   * (F.35). Sent with the save; if the post changed since, the server
   * refuses it (409 post_changed) and the words stay here.
   */
  revision?: number;
};

export const EMPTY_DRAFT: Draft = {
  mode: "vent",
  title: "",
  text: "",
  anonymous: false,
  commentsOpen: true,
  reactionsOpen: true,
  contentWarning: "",
  isNsfw: false,
  visibility: "public",
  communityId: null,
  threadTitle: "",
  threadSlug: null,
  threadPosition: null,
  storyId: null,
  tags: [],
  scheduledFor: null,
  allowReposts: true,
  quoteOf: null,
  isSensitive: false,
};

export type DraftCheck = { ok: true } | { ok: false; error: string; field?: keyof Draft };

/** Anonymous is only for posts (not in a thread, not chapters), public or link-only. */
export function canBeAnonymous(draft: Pick<Draft, "mode" | "visibility">): boolean {
  return draft.mode === "vent" && (draft.visibility === "public" || draft.visibility === "ghost");
}

/**
 * Can "Allow reposts" matter? Only public posts by a named author can be
 * reposted or quoted; otherwise the switch shows greyed out.
 */
export function repostsPossible(draft: Pick<Draft, "visibility" | "anonymous" | "mode">): boolean {
  return draft.visibility === "public" && !(draft.mode === "vent" && draft.anonymous);
}

/** Whether a thread is picked. */
export function inThread(draft: Pick<Draft, "mode" | "threadTitle">): boolean {
  return draft.mode === "vent" && !!draft.threadTitle.trim();
}

/**
 * Switching mode clears what the new mode can't have. Anonymity is one of
 * them: the Write screen asks before an anonymous post becomes a chapter
 * (modeRevealsName, packages/shared/src/post-rules.ts). A chapter isn't in
 * a thread.
 */
export function withMode(draft: Draft, mode: WriteMode): Draft {
  return {
    ...draft,
    mode,
    anonymous: mode === "vent" ? draft.anonymous : false,
    threadTitle: mode === "vent" ? draft.threadTitle : "",
    threadSlug: mode === "vent" ? draft.threadSlug : null,
    threadPosition: mode === "vent" ? draft.threadPosition : null,
    storyId: mode === "story" ? draft.storyId : null,
    // A chapter can't quote a post.
    quoteOf: mode === "story" ? null : draft.quoteOf,
  };
}

/**
 * Picking in "Add to a thread" (F.39): one of yours (with its slug and
 * next part), a new one (slug null, part 1), or null for Not in a thread.
 * Back to its own thread keeps its part number. A thread shows your name,
 * so it's never anonymous: the Write screen asks first
 * (threadRevealsName).
 */
export function withThread(
  draft: Draft,
  thread: { slug: string | null; title: string; nextPart?: number | null } | null,
): Draft {
  if (!thread) return { ...draft, threadTitle: "", threadSlug: null, threadPosition: null };
  const same = !!thread.slug && thread.slug === draft.threadSlug;
  return {
    ...draft,
    anonymous: false,
    threadTitle: thread.title,
    threadSlug: thread.slug,
    threadPosition: same ? draft.threadPosition : (thread.nextPart ?? (thread.slug ? null : 1)),
  };
}

/**
 * The modes the switch offers. Once it's on the server (a saved draft or a
 * published post) a chapter stays a chapter of its story, and nothing else
 * can become one, as on the web (F.35): the server keeps the story it was
 * made with.
 */
export function modesFor(opts: { saved: boolean; mode: WriteMode }): readonly WriteMode[] {
  if (!opts.saved) return WRITE_MODES;
  return opts.mode === "story" ? ["story"] : WRITE_MODES.filter((m) => m !== "story");
}

/**
 * Where it's posted once the communities you can post in have loaded (null:
 * they couldn't be). A new post drops one you can't post in; a saved draft
 * or published post keeps its own until you pick another (F.35), and the
 * server says so if you can't publish there.
 */
export function communityAfterLoading(
  draft: Pick<Draft, "communityId">,
  opts: { saved: boolean; loaded: readonly string[] | null },
): string | null {
  if (opts.saved || !opts.loaded || !draft.communityId) return draft.communityId;
  return opts.loaded.includes(draft.communityId) ? draft.communityId : null;
}

/**
 * A new chapter for this story: its "Allow reposts" starts at the previous
 * chapter's setting, on for the first (F.31, as the server does when the
 * switch is left out). `lastChapterAllowsReposts` comes from GET /api/stories.
 */
export function withStory(draft: Draft, story: { id: string; lastChapterAllowsReposts?: boolean | null }): Draft {
  return { ...draft, storyId: story.id, allowReposts: chapterAllowReposts(undefined, story.lastChapterAllowsReposts) };
}

/**
 * Turning anonymous on. From Followers or Mutuals the writer picks Public
 * or Link only first (`audience`); without one nothing changes, so the
 * audience is never widened behind their back (F.30).
 */
export function withAnonymous(draft: Draft, anonymous: boolean, audience?: "public" | "ghost"): Draft {
  if (!anonymous) return { ...draft, anonymous };
  if (draft.mode !== "vent") return draft;
  // Anonymous posts aren't in a thread (threads show your name).
  const off = withThread(draft, null);
  if (audience) return { ...off, anonymous: true, visibility: audience };
  if (anonymousNeedsAudience(draft.visibility)) return draft;
  return { ...off, anonymous: true };
}

export function checkDraft(draft: Draft, now: Date = new Date()): DraftCheck {
  if (!draft.text.trim()) return { ok: false, error: "Write something first.", field: "text" };
  if (draft.text.length > MAX_POST_TEXT) return { ok: false, error: "That's longer than a post can be.", field: "text" };
  if ([...draft.title].length > MAX_POST_TITLE) return { ok: false, error: `Titles are up to ${MAX_POST_TITLE} characters.`, field: "title" };
  const cw = normaliseContentWarning(draft.contentWarning);
  if (!cw.ok) return { ok: false, error: cw.error, field: "contentWarning" };
  if (draft.mode === "story" && !draft.storyId) return { ok: false, error: "Pick a story for this chapter.", field: "storyId" };
  const conflict = anonymousConflict({
    isAnonymous: draft.anonymous,
    visibility: draft.visibility,
    seriesTitle: inThread(draft) ? draft.threadTitle : null,
    storyId: draft.mode === "story" ? draft.storyId : null,
  });
  if (conflict) return { ok: false, error: conflict, field: "anonymous" };
  if (draft.tags.length > MAX_TAGS) return { ok: false, error: `Up to ${MAX_TAGS} tags.`, field: "tags" };
  for (const t of draft.tags) {
    const c = checkCustomTag(t);
    if (!c.ok) return { ok: false, error: c.error, field: "tags" };
  }
  if (draft.scheduledFor) {
    const at = new Date(draft.scheduledFor);
    if (Number.isNaN(at.getTime())) return { ok: false, error: "Pick a time to post.", field: "scheduledFor" };
    if (at.getTime() < now.getTime() + 60_000) return { ok: false, error: "Pick a time at least a minute from now.", field: "scheduledFor" };
  }
  return { ok: true };
}

/** "Don't quote" (or "Post without the quote"): off this post, and off the saved draft. */
export function withoutQuote(draft: Draft): Draft {
  return { ...draft, quoteOf: null, dropQuote: true };
}

/** Tags typed as "grief, night shift" → cleaned, unique. */
export function parseTags(input: string): string[] {
  const out: string[] = [];
  for (const raw of input.split(",")) {
    const t = raw.trim().replace(/^#+/, "").replace(/\s+/g, " ");
    if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  return out;
}

/** The request: where to send it and the JSON body. */
export function buildRequest(draft: Draft): { path: string; body: Record<string, unknown> } {
  const cw = normaliseContentWarning(draft.contentWarning);
  const common: Record<string, unknown> = {
    // The composer's marks (**bold** etc.) as the web editor's HTML (F.27).
    content: markdownToHtml(draft.text),
    commentsOpen: draft.commentsOpen,
    reactionsOpen: draft.reactionsOpen,
    visibility: draft.visibility,
    // Every time (F.33); crisis wording not marked sensitive gets 409
    // confirm_sensitive, answered by withSensitiveAnswer.
    isSensitive: draft.isSensitive,
  };
  if (draft.title.trim()) common.title = draft.title.trim();
  if (draft.tags.length) common.customTags = draft.tags;
  if (draft.scheduledFor) common.scheduledFor = draft.scheduledFor;

  if (draft.mode === "story" && draft.storyId) {
    // NSFW, CW, community and anonymity come from the story; the reposts
    // switch is the chapter's own (F.30).
    return { path: `/api/stories/${draft.storyId}/chapters`, body: { ...common, allowReposts: draft.allowReposts } };
  }
  const body: Record<string, unknown> = {
    ...common,
    isNsfw: draft.isNsfw,
    contentWarning: cw.ok ? cw.value : null,
  };
  body.allowReposts = draft.allowReposts;
  if (draft.quoteOf) body.quoteOf = draft.quoteOf;
  if (draft.communityId) body.communityId = draft.communityId;
  // A thread (F.39): one of yours by its slug, or a new one by its name.
  if (inThread(draft)) {
    if (draft.threadSlug) body.seriesSlug = draft.threadSlug;
    else body.seriesTitle = draft.threadTitle.trim();
    if (draft.threadPosition) body.seriesPosition = draft.threadPosition;
  }
  if (draft.mode === "vent" && draft.anonymous) body.isAnonymous = true;
  return { path: "/api/posts", body };
}

/**
 * Saving or publishing a draft that's already on the server: PATCH
 * /api/posts/:id. Every field is sent, so clearing one clears it. The tags
 * are sent as they stand (by name) and replace the draft's, removing one
 * included (F.21); the story stays as it was.
 */
export function buildDraftUpdate(draft: Draft, id: string, isDraft: boolean): { path: string; body: Record<string, unknown> } {
  const { body } = buildRequest({ ...draft, scheduledFor: isDraft ? null : draft.scheduledFor });
  const out: Record<string, unknown> = { ...body, title: draft.title.trim(), isDraft, customTags: draft.tags };
  // A quote is made when the post is created; a draft keeps it, or takes
  // it off with quoteOf: null (it can't add or change one later).
  delete out.quoteOf;
  if (!draft.quoteOf && draft.dropQuote) out.quoteOf = null;
  if (draft.mode !== "story") {
    out.communityId = draft.communityId ?? null;
    const threaded = inThread(draft);
    out.seriesSlug = threaded && draft.threadSlug ? draft.threadSlug : null;
    out.seriesTitle = threaded && !draft.threadSlug ? draft.threadTitle.trim() : null;
    out.seriesPosition = threaded ? draft.threadPosition : null;
    out.isAnonymous = draft.mode === "vent" && draft.anonymous;
  }
  if (draft.revision !== undefined) out.revision = draft.revision;
  return { path: `/api/posts/${id}`, body: out };
}

/** A new draft on the server: the usual request, saved as a draft (never scheduled). */
export function buildDraftCreate(draft: Draft): { path: string; body: Record<string, unknown> } {
  const { path, body } = buildRequest({ ...draft, scheduledFor: null });
  return { path, body: { ...body, isDraft: true } };
}

/**
 * A saved draft (GET /api/me/drafts/:id) back in the Write screen. One saved
 * in the old Thread mode opens as a Post with its thread picked (F.39).
 */
export function draftFromServer(d: DraftDetail): Draft {
  const mode: WriteMode = d.kind === "chapter" ? "story" : "vent";
  const threaded = d.kind === "thread" && !!(d.seriesTitle || d.seriesSlug);
  return {
    ...EMPTY_DRAFT,
    mode,
    title: d.title ?? "",
    text: htmlToMarkdown(d.content),
    anonymous: mode === "vent" && d.isAnonymous,
    commentsOpen: d.commentsOpen,
    reactionsOpen: d.reactionsOpen ?? true,
    contentWarning: d.contentWarning ?? "",
    isNsfw: d.isNsfw,
    visibility: d.visibility,
    communityId: mode === "story" ? null : d.communityId,
    threadTitle: threaded ? (d.seriesTitle || d.seriesSlug || "") : "",
    threadSlug: threaded ? (d.seriesSlug ?? null) : null,
    threadPosition: threaded ? (d.seriesPosition ?? null) : null,
    storyId: mode === "story" ? d.storyId : null,
    tags: d.tags,
    scheduledFor: null,
    // As saved (F.30). An older server that doesn't say: off, never
    // quietly back on.
    allowReposts: d.allowReposts ?? false,
    quoteOf: mode === "story" ? null : (d.quoteOf ?? null),
    isSensitive: !!d.isSensitive,
    revision: d.revision,
  };
}

/** A published post of yours, as read from `fragments` (Write's edit mode). */
export type EditablePost = {
  title: string | null;
  content: string | null;
  comments_open: boolean | null;
  reactions_open: boolean | null;
  is_nsfw: boolean | null;
  is_anonymous: boolean | null;
  visibility: Visibility | null;
  content_warning: string | null;
  community_id: string | null;
  series_title: string | null;
  series_slug?: string | null;
  series_position?: number | null;
  story_id: string | null;
  allow_reposts: boolean | null;
  quote_of?: string | null;
  is_sensitive?: boolean | null;
  revision?: number;
  tags: string[];
};

/** Your published post back in the Write screen, to edit (PATCH /api/posts/:id). */
export function draftFromPost(p: EditablePost): Draft {
  const mode: WriteMode = p.story_id ? "story" : "vent";
  const threaded = mode === "vent" && !!p.series_slug;
  return {
    ...EMPTY_DRAFT,
    mode,
    title: p.title ?? "",
    text: htmlToMarkdown(p.content),
    anonymous: mode === "vent" && !!p.is_anonymous,
    commentsOpen: p.comments_open ?? true,
    reactionsOpen: p.reactions_open ?? true,
    contentWarning: p.content_warning ?? "",
    isNsfw: !!p.is_nsfw,
    visibility: p.visibility ?? "public",
    communityId: mode === "story" ? null : p.community_id,
    threadTitle: threaded ? (p.series_title || p.series_slug || "") : "",
    threadSlug: threaded ? (p.series_slug ?? null) : null,
    threadPosition: threaded ? (p.series_position ?? null) : null,
    storyId: mode === "story" ? p.story_id : null,
    tags: p.tags,
    scheduledFor: null,
    allowReposts: p.allow_reposts !== false,
    quoteOf: mode === "story" ? null : (p.quote_of ?? null),
    isSensitive: !!p.is_sensitive,
    revision: p.revision,
  };
}

/**
 * Saving an edit to a published post: PATCH /api/posts/:id with every field
 * (as for a draft), never as a draft and never rescheduled.
 */
export function buildPostEdit(draft: Draft, id: string): { path: string; body: Record<string, unknown> } {
  const { path, body } = buildDraftUpdate({ ...draft, scheduledFor: null }, id, false);
  delete body.scheduledFor;
  return { path, body };
}

/** Preset times for "Schedule" (DESIGN.md PlusSchedule): later today, tonight, tomorrow morning. */
export function schedulePresets(now: Date = new Date()): { label: string; at: Date }[] {
  const inOneHour = new Date(now.getTime() + 60 * 60_000);
  inOneHour.setMinutes(0, 0, 0);
  if (inOneHour.getTime() - now.getTime() < 30 * 60_000) inOneHour.setHours(inOneHour.getHours() + 1);
  const tonight = new Date(now);
  tonight.setHours(20, 0, 0, 0);
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  const presets = [{ label: "In about an hour", at: inOneHour }];
  if (tonight.getTime() - now.getTime() > 60 * 60_000) presets.push({ label: "Tonight, 8 pm", at: tonight });
  presets.push({ label: "Tomorrow, 9 am", at: tomorrow });
  return presets;
}

/** The days offered as chips: today and the six after it. */
export const SCHEDULE_DAYS = 7;

const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/**
 * Where the schedule sheet starts: the post's own day and time, or 9 am
 * tomorrow. `days` are the offsets from today to offer; a post scheduled
 * further off (the website takes any date) keeps its own day among them.
 */
export function scheduleStart(value: Date | null, now: Date = new Date()): { dayOffset: number; time: string; days: number[] } {
  const days = Array.from({ length: SCHEDULE_DAYS }, (_, i) => i);
  if (!value || Number.isNaN(value.getTime()) || value <= now) return { dayOffset: 1, time: "09:00", days };
  // Rounded: a day the clocks change is 23 or 25 hours long.
  const dayOffset = Math.round((midnight(value) - midnight(now)) / 86_400_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    dayOffset,
    time: `${pad(value.getHours())}:${pad(value.getMinutes())}`,
    days: dayOffset < SCHEDULE_DAYS ? days : [...days, dayOffset],
  };
}

/**
 * The writer's answer to 409 confirm_sensitive (F.33), added to the request
 * sent again: "Mark sensitive and post" marks it; "Post as is" confirms it
 * goes up unmarked.
 */
export type SensitiveAnswer = "mark" | "as-is";

export function withSensitiveAnswer(body: Record<string, unknown>, answer: SensitiveAnswer | null): Record<string, unknown> {
  if (answer === "mark") return { ...body, isSensitive: true };
  if (answer === "as-is") return { ...body, isSensitive: false, sensitiveConfirmed: true };
  return body;
}

/** "Part number" as typed: a whole number from 1, or null when empty. */
export function parsePart(input: string): number | null {
  const digits = input.replace(/\D/g, "");
  if (!digits) return null;
  return Math.max(1, Math.min(9999, parseInt(digits, 10)));
}


/**
 * Tag suggestions as you type (F.34, like the web's tag selector): existing
 * tags matching the part after the last comma, those starting with it
 * first, leaving out tags already typed. `known` should already be
 * app-safe (appSafeTags).
 */
export function tagSuggestions(text: string, known: readonly string[], max = 5): string[] {
  const parts = text.split(",");
  const needle = parts[parts.length - 1].trim().replace(/^#+/, "").toLowerCase();
  if (!needle) return [];
  const typed = new Set(parts.slice(0, -1).map((p) => p.trim().replace(/^#+/, "").toLowerCase()));
  const matches = known.filter((t) => {
    const l = t.toLowerCase();
    return l !== needle && l.includes(needle) && !typed.has(l);
  });
  const starts = matches.filter((t) => t.toLowerCase().startsWith(needle));
  const rest = matches.filter((t) => !t.toLowerCase().startsWith(needle));
  return [...starts, ...rest].slice(0, max);
}

/** The tag text with the part being typed replaced by a picked suggestion, ready for the next. */
export function withTagSuggestion(text: string, tag: string): string {
  const parts = text.split(",");
  parts[parts.length - 1] = parts.length > 1 ? ` ${tag}` : tag;
  return `${parts.join(",")}, `;
}

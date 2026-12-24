import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { writeRateLimiter } from "@/utils/rate-limit";
import { moderateText } from "@/utils/text-moderation";
import { slugify } from "@/utils/slug";
import { sanitizePostHtml } from "@/utils/sanitize-html";
import { containsSelfHarm, flagSelfHarm } from "@/lib/crisis/self-harm";
import { pushNewChapter } from "@/lib/push/events";
import { checkCanWrite, failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";
import {
  ARCHIVED_NO_EDIT,
  CONFIRM_SENSITIVE_CODE,
  CONFIRM_SENSITIVE_PROMPT,
  POST_CHANGED_CODE,
  POST_CHANGED_MESSAGE,
  QUOTE_GONE_PROMPT,
  QUOTE_UNAVAILABLE_CODE,
  anonymousConflict,
  chapterAllowReposts,
  isArchived,
  needsSensitiveAnswer,
  normaliseContentWarning,
  quoteNeedsRecheck,
} from "@ostracon/shared/post-rules";
import { postTypeFor, wordCount } from "@ostracon/shared/story-rules";
import { isSeriesSlug, summariseThreads, uniqueSeriesSlug, type ThreadRow } from "@ostracon/shared/series";
import { blockedTagMessage, checkCustomTag, isBlockedTag } from "@ostracon/shared/blocked-tags";
import { postOwner } from "@/lib/server/post-owner";
import { perkRefusal } from "@/lib/server/entitlements";
import { schedulesPost } from "@/lib/entitlements";
import { notifyQuote, repostableOriginal } from "@/lib/server/reposts";
import { notifyMentions } from "@/lib/server/mentions";

/**
 * Post writes. Shared by the server actions (src/actions/fragment-actions.ts)
 * and the JSON API (src/app/api/posts, docs/api.md). Every save is sanitised,
 * checked for self-harm language and harmful text, and rate limited, then
 * written with the service role (users can't write posts directly since
 * migration 006). Server only.
 *
 * Crisis wording (F.32): a post or chapter going live with self-harm
 * language is refused with 409 confirm_sensitive (nothing saved) unless
 * it's marked sensitive (isSensitive true) or the writer chose to post it
 * as is (sensitiveConfirmed, F.33). Staff are flagged and pushed whenever such a post is published,
 * whatever the answer.
 */

export const MAX_POST_LENGTH = 50000;
export const MAX_POST_TITLE_LENGTH = 300;
const VISIBILITIES = ["public", "followers", "mutuals", "ghost"] as const;
export type PostVisibility = (typeof VISIBILITIES)[number];

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PostInput = {
  title?: string | null;
  content: string;
  commentsOpen?: boolean;
  reactionsOpen?: boolean;
  isNsfw?: boolean;
  isDraft?: boolean;
  communityId?: string | null;
  /** Chosen tag ids. */
  tagIds?: string[];
  /**
   * A thread (F.39): `seriesSlug` joins one of yours (picked in Write's
   * "Add to a thread"); `seriesTitle` alone starts a new one. A post never
   * joins a thread because its name matches.
   */
  seriesSlug?: string | null;
  seriesTitle?: string | null;
  /** Its part number; left out, the thread's next part. */
  seriesPosition?: number | null;
  /**
   * A chapter of this story (yours). Chapters take the story's NSFW flag, content warning and
   * community; they can't be anonymous or part of a thread.
   */
  storyId?: string | null;
  scheduledFor?: string | null;
  visibility?: PostVisibility;
  /** Shown as "Anonymous" everywhere; the author still manages it. */
  isAnonymous?: boolean;
  /** Optional, up to 60 characters: the post stays collapsed behind it. */
  contentWarning?: string | null;
  /** New tags by name (created if they don't exist; explicit terms refused). */
  customTags?: string[];
  /**
   * "Allow reposts": others may repost or quote it. Left out: a post starts
   * on, a new chapter takes the previous chapter's setting.
   */
  allowReposts?: boolean;
  /**
   * A quote post of this post (public, non-anonymous, reposts
   * allowed; not across a block). Shown under the text as a quiet card.
   */
  quoteOf?: string | null;
  /**
   * The writer marked it sensitive (F.32): Support and Relate reactions
   * only, no reposts or quotes, not in Hot. Left out: it isn't. True also
   * answers confirm_sensitive.
   */
  isSensitive?: boolean;
  /**
   * The writer was asked (409 confirm_sensitive) and chose "Post as is"
   * (F.33): crisis wording goes up without being marked sensitive.
   */
  sensitiveConfirmed?: boolean;
};

/**
 * An edit (F.35). Anything left out (undefined) keeps the post's value;
 * null or "" clears what can be cleared. Story and quote are fixed when the
 * post is made.
 */
export type PostUpdate = Partial<Omit<PostInput, "storyId" | "quoteOf">> & {
  /**
   * The version the edit started from (fragments.revision). If the post has
   * changed since: 409 post_changed. Left out (older apps), the edit still
   * can't overwrite a change made while it runs, but it can't take
   * Anonymous off a published post.
   */
  revision?: number;
  /**
   * Take the quote off (a draft whose original can't be quoted any more is
   * published without it).
   */
  dropQuote?: boolean;
  // tagIds or customTags (either one) replaces the post's tags with them;
  // leaving both out keeps its tags.
};

export const MAX_TAGS_PER_POST = 20;

export type PostSuccess<T> = {
  success: true;
  data: T;
};

export type PostResult<T> =
  | PostSuccess<T>
  // `revision`: the post was saved at that version, but something after it failed.
  | (WriteFailure & { code?: string; revision?: number });

/** The post changed since this edit was started (or while it ran). */
function postChanged(): WriteFailure & { code: string } {
  return { ...failure(POST_CHANGED_MESSAGE, 409), code: POST_CHANGED_CODE };
}

/**
 * The quoted post can't be quoted any more (deleted, made private, quotes
 * turned off, a block): code `quote_unavailable`, so the composer can offer
 * to post without it.
 */
function quoteGone(status = 409): WriteFailure & { code: string } {
  return { ...failure(QUOTE_GONE_PROMPT.error, status), code: QUOTE_UNAVAILABLE_CODE };
}

/** Why a quote was refused: gone, or the check itself failed (try again). */
function quoteFailure(refused: WriteFailure): WriteFailure & { code?: string } {
  return refused.status === 500 ? refused : quoteGone();
}

/** Crisis wording going live: ask the writer whether it's sensitive first. */
function askSensitive(): WriteFailure & { code: string } {
  return { ...failure(CONFIRM_SENSITIVE_PROMPT.error, 409), code: CONFIRM_SENSITIVE_CODE };
}

/** The story's last chapter's "Allow reposts", or null for its first chapter. */
async function previousChapterAllowsReposts(storyId: string): Promise<boolean | null> {
  const { data } = await createAdminClient()
    .from("fragments")
    .select("allow_reposts")
    .eq("story_id", storyId)
    .is("deleted_at", null)
    .order("chapter_position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const value = (data as { allow_reposts?: boolean | null } | null)?.allow_reposts;
  return typeof value === "boolean" ? value : null;
}

type SeriesColumns = { series_slug: string | null; series_title: string | null; series_position: number | null };
const NO_SERIES: SeriesColumns = { series_slug: null, series_title: null, series_position: null };

function partNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.min(Math.floor(value), 9999) : null;
}

/** Your threads' rows (any state, not deleted): for joining one, and for a new one's slug. */
async function threadRows(userId: string, slug?: string): Promise<ThreadRow[]> {
  let query = createAdminClient()
    .from("fragments")
    .select("series_slug, series_title, series_position, is_draft, scheduled_for, published_at, created_at")
    .eq("user_id", userId)
    .not("series_slug", "is", null)
    .is("deleted_at", null);
  if (slug) query = query.eq("series_slug", slug);
  const { data } = await query.limit(2000);
  return (data ?? []) as ThreadRow[];
}

/**
 * Which thread a post goes in (F.39). Joining one is always an explicit
 * pick: `seriesSlug` names one of your threads. `seriesTitle` alone starts
 * a new thread, with a slug none of your threads has, so a post never joins
 * an old thread because its name matches. On an edit, the post's own
 * thread sent back (by slug, or by its name) keeps it where it is; null or
 * "" for both takes it out; leaving both out keeps it. Part number: as
 * sent, else the thread's next part (1 for a new thread).
 */
async function resolveThread(
  userId: string,
  input: { seriesSlug?: string | null; seriesTitle?: string | null; seriesPosition?: number | null },
  current: SeriesColumns | null = null,
): Promise<{ ok: true; series: SeriesColumns } | { ok: false; failure: WriteFailure }> {
  const slugSent = input.seriesSlug !== undefined;
  const titleSent = input.seriesTitle !== undefined;
  const slug = typeof input.seriesSlug === "string" ? input.seriesSlug.trim() : "";
  const title = typeof input.seriesTitle === "string" ? input.seriesTitle.trim().slice(0, 200) : "";
  const sentPart = input.seriesPosition === undefined ? undefined : partNumber(input.seriesPosition);

  // Left out (an edit): stays where it is; the part number can still change.
  if (current && !slugSent && !titleSent) {
    if (!current.series_slug) return { ok: true, series: NO_SERIES };
    return { ok: true, series: { ...current, series_position: sentPart === undefined ? current.series_position : sentPart } };
  }
  // Its own thread sent back: stays (and keeps the thread's name).
  const own =
    !!current?.series_slug &&
    (slug ? slug === current.series_slug : !!title && (title === current.series_title || slugify(title) === current.series_slug));
  if (own && current) {
    return { ok: true, series: { ...current, series_position: sentPart === undefined ? current.series_position : sentPart } };
  }
  if (slug) {
    if (!isSeriesSlug(slug)) return { ok: false, failure: failure("Thread not found", 404) };
    const [thread] = summariseThreads(await threadRows(userId, slug));
    if (!thread) return { ok: false, failure: failure("Thread not found", 404) };
    return { ok: true, series: { series_slug: thread.slug, series_title: thread.title, series_position: sentPart ?? thread.nextPart } };
  }
  if (title) {
    const taken = new Set((await threadRows(userId)).map((r) => r.series_slug!).filter(Boolean));
    const fresh = uniqueSeriesSlug(slugify(title), taken);
    return { ok: true, series: { series_slug: fresh, series_title: title, series_position: sentPart ?? 1 } };
  }
  return { ok: true, series: NO_SERIES };
}

/**
 * Scheduling a post (or chapter) for later is an Ostracon+ perk
 * (src/lib/entitlements.ts): refused with 403 `plus_required` otherwise,
 * for the web's actions and the API alike. null: carry on.
 */
async function scheduleRefusal(
  ctx: WriteContext,
  scheduledFor: string | null | undefined,
  alreadyScheduledFor: string | null = null,
): Promise<(WriteFailure & { code: string }) | null> {
  if (!schedulesPost(scheduledFor, alreadyScheduledFor)) return null;
  return perkRefusal(ctx.userId, "schedule");
}

/** A live post, a draft, or one waiting for its time (migration 033). */
type PostState = { state: "draft" | "live" } | { state: "scheduled"; at: string };

/**
 * What an edit leaves the post as. A live post stays live unless it's made a
 * draft. Otherwise, isDraft false is needed to put it up:
 *   scheduledFor a time still to come -> scheduled; its own time -> kept;
 *   null, or a time that has passed   -> up now (without isDraft: a draft);
 *   left out -> a scheduled post keeps its time (older apps never send it).
 */
function nextState(
  current: { is_draft: boolean | null; scheduled_for: string | null },
  input: { isDraft?: boolean; scheduledFor?: string | null },
): PostState {
  if (input.isDraft === true) return { state: "draft" };
  if (!current.is_draft) return { state: "live" };
  const stored = current.scheduled_for;
  if (stored && input.scheduledFor === undefined) return { state: "scheduled", at: stored };
  if (input.isDraft === false || stored) {
    const sent = input.scheduledFor ?? null;
    if (stored && sent && Date.parse(sent) === Date.parse(stored)) return { state: "scheduled", at: stored };
    if (schedulesPost(sent)) return { state: "scheduled", at: new Date(sent as string).toISOString() };
  }
  return { state: input.isDraft === false ? "live" : "draft" };
}

/** Sanitise and validate the parts every save shares. */
function prepare(input: PostInput):
  | {
      ok: true;
      content: string;
      title: string;
      visibility?: PostVisibility;
      contentWarning: string | null;
    }
  | { ok: false; failure: WriteFailure } {
  if (!input || typeof input !== "object") {
    return { ok: false, failure: failure("Post content is required", 400) };
  }
  // Keep only what the editor produces (no style or other attributes).
  const content = sanitizePostHtml(typeof input.content === "string" ? input.content : "");
  if (!content || content.trim().length === 0) {
    return { ok: false, failure: failure("Post content is required", 400) };
  }
  if (content.length > MAX_POST_LENGTH) {
    return { ok: false, failure: failure("Post content is too long", 400) };
  }
  const title = typeof input.title === "string" ? input.title : "";
  if (title.length > MAX_POST_TITLE_LENGTH) {
    return {
      ok: false,
      failure: failure(`Post title must be ${MAX_POST_TITLE_LENGTH} characters or less`, 400),
    };
  }
  if (input.visibility !== undefined && !VISIBILITIES.includes(input.visibility)) {
    return { ok: false, failure: failure("Unknown visibility", 400) };
  }
  const cw = normaliseContentWarning(input.contentWarning);
  if (!cw.ok) return { ok: false, failure: failure(cw.error, 400) };
  const threadName = input.seriesTitle?.trim() || input.seriesSlug?.trim() || null;
  const conflict = anonymousConflict({
    isAnonymous: !!input.isAnonymous,
    visibility: input.visibility,
    seriesTitle: threadName,
    storyId: input.storyId,
  });
  if (conflict) return { ok: false, failure: failure(conflict, 400) };
  if (input.storyId && threadName) {
    return { ok: false, failure: failure("A story chapter can't also be part of a thread", 400) };
  }
  return {
    ok: true,
    content,
    title,
    visibility: input.visibility,
    contentWarning: cw.value,
  };
}

/** Short stable slug for tags with no a-z/0-9 (e.g. non-Latin scripts). */
function fallbackSlug(tag: string): string {
  let h = 0x811c9dc5;
  for (const ch of tag.toLowerCase()) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `t-${h.toString(16)}`;
}

/**
 * The tag ids to link: chosen ids (explicit ones refused) plus custom tags,
 * created with the service role if new. Refuses blocked terms with a clear
 * message (packages/shared/src/blocked-tags.ts).
 */
async function resolveTags(
  input: PostInput,
): Promise<{ ok: true; ids: string[] } | { ok: false; failure: WriteFailure }> {
  const admin = createAdminClient();
  const chosen = Array.isArray(input.tagIds)
    ? [...new Set(input.tagIds.filter((t) => typeof t === "string" && UUID_RE.test(t)))]
    : [];
  const custom = Array.isArray(input.customTags) ? input.customTags : [];
  if (chosen.length + custom.length > MAX_TAGS_PER_POST) {
    return { ok: false, failure: failure(`Up to ${MAX_TAGS_PER_POST} tags per post`, 400) };
  }

  const ids: string[] = [];
  if (chosen.length > 0) {
    const { data: tags } = await admin.from("tags").select("id, tag").in("id", chosen);
    for (const t of tags ?? []) {
      if (isBlockedTag(t.tag as string)) {
        return { ok: false, failure: failure(blockedTagMessage(t.tag as string), 400) };
      }
      ids.push(t.id as string);
    }
  }

  for (const raw of custom) {
    const checked = checkCustomTag(raw);
    if (!checked.ok) return { ok: false, failure: failure(checked.error, 400) };
    if (moderateText(checked.tag).flagged) {
      return { ok: false, failure: failure(`"${checked.tag}" can't be used as a tag`, 400) };
    }
    const slug = slugify(checked.tag) || fallbackSlug(checked.tag);
    // Same slug, or the same name in another case ("Late Night" = "late night").
    const { data: bySlug } = await admin
      .from("tags")
      .select("id, tag")
      .eq("slug", slug)
      .maybeSingle();
    const existing =
      bySlug ??
      (
        await admin
          .from("tags")
          .select("id, tag")
          .ilike("tag", checked.tag.replace(/[\\%_]/g, (c) => `\\${c}`))
          .limit(1)
          .maybeSingle()
      ).data;
    if (existing) {
      if (isBlockedTag(existing.tag as string)) {
        return { ok: false, failure: failure(blockedTagMessage(existing.tag as string), 400) };
      }
      ids.push(existing.id as string);
      continue;
    }
    const { data: created, error } = await admin
      .from("tags")
      .upsert({ tag: checked.tag, slug }, { onConflict: "slug", ignoreDuplicates: true })
      .select("id")
      .maybeSingle();
    let id = created?.id as string | undefined;
    if (!id) {
      // Someone created it at the same moment.
      const { data: again } = await admin.from("tags").select("id").eq("slug", slug).maybeSingle();
      id = again?.id as string | undefined;
    }
    if (error && !id) {
      console.error("[posts] custom tag failed:", error);
      return { ok: false, failure: failure("Couldn't add that tag", 500) };
    }
    if (id) ids.push(id);
  }
  return { ok: true, ids: [...new Set(ids)] };
}

/** Harmful text (not self-harm) goes to the queue as a keyword flag. */
async function queueKeywordFlag(postId: string, reason: string, riskLevel: string) {
  const { error } = await createAdminClient().from("posts_moderation").insert({
    post_id: postId,
    reported_by: null,
    reason,
    risk_level: riskLevel,
    status: "pending",
  });
  if (error) console.error("[posts] keyword flag failed:", error);
}

/**
 * Can the caller post in this community (member, not banned, allowed by the
 * community's post permission)? null: yes. 500: couldn't tell. Shared with
 * stories. release_scheduled_post() (migration 033) has the same rules for
 * scheduled posts.
 */
export async function checkCommunityPosting(
  ctx: WriteContext,
  communityId: string,
): Promise<WriteFailure | null> {
  const userId = ctx.userId;
  if (!UUID_RE.test(communityId)) return failure("Community not found", 404);
  const admin = createAdminClient();
  const [banRow, communityRow, memberRow] = await Promise.all([
    admin
      .from("community_bans")
      .select("expires_at")
      .eq("community_id", communityId)
      .eq("user_id", userId)
      .maybeSingle(),
    admin.from("communities").select("post_permission").eq("id", communityId).maybeSingle(),
    admin
      .from("community_members")
      .select("role")
      .eq("community_id", communityId)
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  const error = banRow.error ?? communityRow.error ?? memberRow.error;
  if (error) {
    console.error("[posts] community check failed:", error);
    return failure("Something went wrong. Please try again.", 500);
  }
  const ban = banRow.data;
  const membership = memberRow.data;

  if (ban && (!ban.expires_at || new Date(ban.expires_at as string) > new Date())) {
    return failure("You are banned from this community", 403);
  }
  if (!communityRow.data) return failure("Community not found", 404);
  if (!membership) return failure("You must be a member to post here", 403);
  const perm = (communityRow.data as { post_permission?: string }).post_permission ?? "members";
  if (perm === "mods" && membership.role !== "admin" && membership.role !== "moderator") {
    return failure("Only mods can post in this community", 403);
  }
  return null;
}

type StoryForChapter = {
  id: string;
  user_id: string;
  is_nsfw: boolean;
  content_warning: string | null;
  community_id: string | null;
};

/** The writer's own story (service role), or null. */
async function storyForChapter(userId: string, storyId: string): Promise<StoryForChapter | null> {
  if (typeof storyId !== "string" || !UUID_RE.test(storyId)) return null;
  const { data } = await createAdminClient()
    .from("stories")
    .select("id, user_id, is_nsfw, content_warning, community_id")
    .eq("id", storyId)
    .maybeSingle();
  if (!data || data.user_id !== userId) return null;
  return data as StoryForChapter;
}

export async function createPost(
  ctx: WriteContext,
  input: PostInput,
): Promise<PostResult<{ id: string }>> {
  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) return failure("Too many requests. Please slow down.", 429);

  const blocked = await checkCanWrite(ctx.userId);
  if (blocked) return blocked;

  const plusRefusal = await scheduleRefusal(ctx, input.isDraft ? null : input.scheduledFor);
  if (plusRefusal) return plusRefusal;

  const prepared = prepare(input);
  if (!prepared.ok) return prepared.failure;
  const { content, title } = prepared;

  // Self-harm language (the DM term list): the writer says whether it's
  // sensitive before it goes up (before anything is written, new tags
  // included); once published it goes to the top of the admin queue either
  // way.
  const selfHarm = containsSelfHarm(title, content);
  const isDraft = !!input.isDraft;
  // For later: stored as scheduled, and released by the job when it's due
  // (api/cron/publish-scheduled). Anything else goes up now.
  const scheduledAt =
    !isDraft && schedulesPost(input.scheduledFor) ? new Date(input.scheduledFor as string).toISOString() : null;
  const live = !isDraft && !scheduledAt;
  if (
    needsSensitiveAnswer({
      isDraft,
      crisisWording: selfHarm,
      isSensitive: input.isSensitive,
      sensitiveConfirmed: input.sensitiveConfirmed,
    })
  ) {
    return askSensitive();
  }

  const tags = await resolveTags(input);
  if (!tags.ok) return tags.failure;

  // A chapter is posted where its story is (below), whatever was sent.
  const communityId = input.storyId ? "" : input.communityId || "";
  if (communityId && !UUID_RE.test(communityId)) {
    return failure("Community not found", 404);
  }

  if (communityId) {
    const refused = await checkCommunityPosting(ctx, communityId);
    if (refused) return refused;
  }

  // A chapter: the story must be the writer's own; it decides NSFW, the
  // content warning and the community.
  let story: StoryForChapter | null = null;
  if (input.storyId) {
    story = await storyForChapter(ctx.userId, input.storyId);
    if (!story) return failure("Story not found", 404);
    if (story.community_id) {
      const refused = await checkCommunityPosting(ctx, story.community_id);
      if (refused) return refused;
    }
  }

  // A quote post: the original must be one they can see and quote. Not a
  // story chapter.
  let quoteOf: string | null = null;
  if (input.quoteOf) {
    if (input.storyId) return failure("A story chapter can't quote a post", 400);
    const quoted = await repostableOriginal(ctx, input.quoteOf, "quote");
    if (!quoted.ok) return quoteFailure(quoted.failure);
    quoteOf = quoted.post.id;
  }

  // A chapter sent without the switch keeps the story's last choice.
  const allowReposts = story
    ? chapterAllowReposts(input.allowReposts, await previousChapterAllowsReposts(story.id))
    : (input.allowReposts ?? true);

  const textMod = moderateText(`${title} ${content}`);
  const isNsfw = story ? story.is_nsfw || textMod.nsfw : !!input.isNsfw || textMod.nsfw;
  let series = NO_SERIES;
  if (!story) {
    const picked = await resolveThread(ctx.userId, input);
    if (!picked.ok) return picked.failure;
    series = picked.series;
  }
  const postType = postTypeFor({ storyId: story?.id, seriesTitle: series.series_title });

  const { data: fragment, error } = await createAdminClient()
    .from("fragments")
    .insert({
      user_id: ctx.userId,
      title,
      content,
      comments_open: input.commentsOpen ?? true,
      reactions_open: input.reactionsOpen ?? true,
      is_nsfw: isNsfw,
      is_draft: !live,
      scheduled_for: scheduledAt,
      // Kept for the check at release; cleared once it's up.
      sensitive_confirmed: !!scheduledAt && selfHarm && !!input.sensitiveConfirmed,
      community_id: story ? story.community_id : communityId || null,
      // A live post is dated by the database.
      published_at: null,
      visibility: prepared.visibility ?? "public",
      is_anonymous: story ? false : !!input.isAnonymous,
      content_warning: story ? story.content_warning : prepared.contentWarning,
      post_type: postType,
      // "N min read" on a story's contents page (migration 011).
      word_count: wordCount(content),
      // The database puts a new chapter at the end.
      story_id: story?.id ?? null,
      allow_reposts: allowReposts,
      quote_of: quoteOf,
      is_sensitive: !!input.isSensitive,
      ...series,
    })
    .select("id")
    .single();

  if (error || !fragment) {
    // The original stopped being quotable between the check and the insert.
    if (error?.code === "23514" && quoteOf) return quoteGone();
    console.error("Error creating fragment:", error);
    return failure("Failed to create post", 500);
  }

  // Self-harm: a top-priority flag (once it's published; staff can't see
  // drafts or scheduled posts) and a push to staff. Otherwise harmful text is flagged.
  if (selfHarm) {
    if (live) after(() => flagSelfHarm({ postId: fragment.id }));
  } else if (textMod.flagged) {
    await queueKeywordFlag(fragment.id, textMod.reasons.join(", "), textMod.riskLevel);
  }

  if (tags.ids.length > 0) {
    // Service role: an anonymous post isn't the user's by user_id.
    const { error: tagError } = await createAdminClient()
      .from("fragments_tags")
      .insert(tags.ids.map((tagId) => ({ fragment_id: fragment.id, tag_id: tagId })));
    if (tagError) console.error("[posts] tags failed:", tagError);
  }

  // A new chapter of a story or post in a thread: push its followers.
  // Scheduled ones are pushed by /api/cron/publish-scheduled when they go live.
  if ((story || series.series_slug) && live) {
    after(() => pushNewChapter(fragment.id));
  }

  // Live now: tell the people it mentions, and a quoted post's author.
  // (Scheduled posts: the cron route, when they go live.)
  if (live) {
    after(() => notifyPostLive(ctx.userId, fragment.id, `${title} ${content}`));
  }

  revalidatePath("/explore");
  if (story) revalidatePath(`/story/${story.id}`);
  return { success: true, data: { id: fragment.id } };
}

/** The stored post an edit starts from: read once, saved only if unchanged. */
const EDIT_COLUMNS =
  "revision, story_id, title, content, comments_open, reactions_open, is_nsfw, is_draft, community_id, published_at, series_slug, series_title, series_position, visibility, is_anonymous, content_warning, allow_reposts, quote_of, is_sensitive, scheduled_for, sensitive_confirmed";

type StoredPost = {
  revision: number;
  story_id: string | null;
  title: string | null;
  content: string | null;
  comments_open: boolean | null;
  reactions_open: boolean | null;
  is_nsfw: boolean | null;
  is_draft: boolean | null;
  community_id: string | null;
  published_at: string | null;
  series_slug: string | null;
  series_title: string | null;
  series_position: number | null;
  visibility: PostVisibility | null;
  is_anonymous: boolean | null;
  content_warning: string | null;
  allow_reposts: boolean | null;
  quote_of: string | null;
  is_sensitive: boolean | null;
  scheduled_for: string | null;
  sensitive_confirmed: boolean | null;
};

/** What was sent, or the stored value when it wasn't (or isn't a boolean). */
function keepFlag(sent: unknown, stored: boolean): boolean {
  return typeof sent === "boolean" ? sent : stored;
}
function keep<T>(sent: T | undefined, stored: T): T {
  return sent === undefined ? stored : sent;
}

/**
 * Save an edit. Everything left out comes from one read of the post, and the
 * write only happens if the post is still at that revision, so an older edit
 * can never undo a newer one (putting a name back on an anonymous post,
 * say): 409 post_changed instead.
 */
export async function updatePost(
  ctx: WriteContext,
  postId: string,
  input: PostUpdate,
): Promise<PostResult<{ id: string; revision: number }>> {
  if (typeof postId !== "string" || !UUID_RE.test(postId)) {
    return failure("Post not found", 404);
  }
  if (!input || typeof input !== "object") return failure("Nothing to save", 400);
  if (input.revision !== undefined && !Number.isInteger(input.revision)) {
    return failure("revision must be a whole number", 400);
  }

  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) return failure("Too many requests. Please slow down.", 429);

  const blocked = await checkCanWrite(ctx.userId);
  if (blocked) return blocked;

  const existing = await postOwner(postId);
  if (!existing || existing.ownerId !== ctx.userId) {
    return failure("You can only edit your own posts", 403);
  }
  if (existing.deletedAt) {
    return failure("This post was removed and can't be edited", 403);
  }

  const { data } = await createAdminClient()
    .from("fragments")
    .select(EDIT_COLUMNS)
    .eq("id", postId)
    .maybeSingle();
  const current = data as unknown as StoredPost | null;
  if (!current) return failure("Post not found", 404);
  // Its community was deleted: nothing about it changes any more, whoever
  // it would be shown to (the database refuses it too, migration 037).
  if (isArchived(current.visibility)) return failure(ARCHIVED_NO_EDIT, 403);
  if (input.revision !== undefined && input.revision !== current.revision) return postChanged();

  const wasLive = !current.is_draft;
  const wasScheduled = !!current.scheduled_for;
  const isAnonymous = keepFlag(input.isAnonymous, !!current.is_anonymous);
  // Putting the name back on a published post takes an edit that has seen it
  // anonymous.
  if (wasLive && current.is_anonymous && !isAnonymous && input.revision === undefined) return postChanged();

  const next = nextState(current, input);
  const isDraft = next.state === "draft";
  const live = next.state === "live";
  if (live && wasLive && schedulesPost(input.scheduledFor, current.published_at)) {
    return failure("This post is already up, so it can't be scheduled.", 400);
  }
  const plusRefusal = await scheduleRefusal(
    ctx,
    next.state === "scheduled" ? next.at : null,
    current.scheduled_for,
  );
  if (plusRefusal) return plusRefusal;

  // A chapter stays in its story (which decides NSFW, the warning and the
  // community).
  const story = current.story_id ? await storyForChapter(ctx.userId, current.story_id) : null;
  if (current.story_id && !story) return failure("Story not found", 404);

  // Publishing a draft that quotes a post: the original must still be one
  // they can quote (the database only checks when the quote is made).
  const quoteOf = current.quote_of ?? null;
  // One that stays scheduled is checked when it's released.
  const staysScheduled = wasScheduled && next.state === "scheduled";
  if (quoteNeedsRecheck({ quoteOf, wasDraft: !wasLive && !staysScheduled, staysDraft: isDraft, dropQuote: input.dropQuote })) {
    const quoted = await repostableOriginal(ctx, quoteOf, "quote");
    if (!quoted.ok) return quoteFailure(quoted.failure);
  }

  // The thread as it will be: what the edit picked, or the post's own.
  const seriesTitle =
    input.seriesSlug === undefined && input.seriesTitle === undefined
      ? current.series_title
      : input.seriesSlug?.trim() || input.seriesTitle?.trim() || null;
  const prepared = prepare({
    title: keep(input.title, current.title),
    content: keep(input.content, current.content ?? ""),
    visibility: input.visibility ?? current.visibility ?? "public",
    contentWarning: keep(input.contentWarning, current.content_warning),
    isAnonymous,
    seriesTitle,
    storyId: story?.id ?? null,
  });
  if (!prepared.ok) return prepared.failure;
  const { content, title } = prepared;

  // Crisis wording going live: the writer says whether it's sensitive
  // first (see createPost). Before anything is written.
  const selfHarm = containsSelfHarm(title, content);
  const wasSensitive = !!current.is_sensitive;
  const textChanged = (current.title ?? "") !== title || (current.content ?? "") !== content;
  // A scheduled post's "Post as is" counts until its words change.
  const answered = wasScheduled && !!current.sensitive_confirmed;
  if (
    needsSensitiveAnswer({
      isDraft,
      crisisWording: selfHarm,
      isSensitive: input.isSensitive,
      sensitiveConfirmed: input.sensitiveConfirmed,
      wasSensitive,
      wasPublished: wasLive || answered,
      textChanged,
    })
  ) {
    return askSensitive();
  }

  // New tags (same rules as posting), checked before anything is written.
  const replacesTags = input.tagIds !== undefined || input.customTags !== undefined;
  const tags = replacesTags ? await resolveTags({ content, tagIds: input.tagIds, customTags: input.customTags }) : null;
  if (tags && !tags.ok) return tags.failure;

  // The community's rules (member, not banned, allowed to post): whenever
  // this puts the post up or changes one that isn't up yet, and whenever the
  // community changes. Someone banned later can still fix a typo in a post
  // that's live, and save a draft.
  const communityId = story
    ? story.community_id
    : keep(input.communityId, current.community_id) || null;
  const goingLive = !isDraft && !wasLive;
  if (communityId && (goingLive || (!story && communityId !== current.community_id))) {
    const refused = await checkCommunityPosting(ctx, communityId);
    if (refused) return refused;
  }

  const textMod = moderateText(`${title} ${content}`);
  const isNsfw = story ? story.is_nsfw || textMod.nsfw : keepFlag(input.isNsfw, !!current.is_nsfw) || textMod.nsfw;
  let series = NO_SERIES;
  if (!story) {
    const picked = await resolveThread(ctx.userId, input, {
      series_slug: current.series_slug,
      series_title: current.series_title,
      series_position: current.series_position,
    });
    if (!picked.ok) return picked.failure;
    series = picked.series;
  }
  const postType = postTypeFor({ storyId: story?.id, seriesTitle: series.series_title });

  const { data: saved, error } = await createAdminClient()
    .from("fragments")
    .update({
      title,
      content,
      comments_open: keepFlag(input.commentsOpen, current.comments_open ?? true),
      reactions_open: keepFlag(input.reactionsOpen, current.reactions_open ?? true),
      is_nsfw: isNsfw,
      is_draft: !live,
      scheduled_for: next.state === "scheduled" ? next.at : null,
      sensitive_confirmed:
        next.state === "scheduled" && selfHarm && (!!input.sensitiveConfirmed || (answered && !textChanged)),
      release_failures: 0,
      community_id: communityId,
      // The database dates a post when it goes up (033); one that's up keeps
      // its date.
      ...(live && wasLive ? {} : { published_at: null }),
      ...series,
      post_type: postType,
      word_count: wordCount(content),
      visibility: prepared.visibility ?? "public",
      // The database moves the author in or out of fragment_authors, and
      // rewrites the comments and notifications that name them (031).
      is_anonymous: story ? false : isAnonymous,
      content_warning: story ? story.content_warning : prepared.contentWarning,
      allow_reposts: keepFlag(input.allowReposts, current.allow_reposts ?? true),
      // Turned on after publishing, the database removes reactions outside
      // Support and Relate, reposts, and hides quotes (migration 029).
      is_sensitive: keepFlag(input.isSensitive, wasSensitive),
      ...(input.dropQuote && quoteOf ? { quote_of: null } : {}),
      updated_at: new Date().toISOString(),
      // Counted by the database; named so that a save always counts, even
      // one that only changes the tags.
      revision: current.revision + 1,
    })
    .eq("id", postId)
    .eq("revision", current.revision)
    .select("id, revision")
    .maybeSingle();

  if (error) {
    console.error("Error updating fragment:", error);
    return failure("Failed to update post", 500);
  }
  // Someone else (another tab, a moderator) changed it while this ran.
  if (!saved) return postChanged();
  const revision = saved.revision as number;

  if (tags?.ok) {
    // Service role: an anonymous post isn't the user's by user_id.
    const admin = createAdminClient();
    const { error: clearError } = await admin.from("fragments_tags").delete().eq("fragment_id", postId);
    const { error: tagError } =
      clearError || tags.ids.length === 0
        ? { error: null }
        : await admin
            .from("fragments_tags")
            .insert(tags.ids.map((tagId) => ({ fragment_id: postId, tag_id: tagId })));
    if (clearError || tagError) {
      console.error("[posts] tags update failed:", clearError ?? tagError);
      return {
        ...failure("Your post was saved, but its tags couldn't be changed. Please try again.", 500),
        revision,
      };
    }
  }

  // Self-harm at top priority once published (flagSelfHarm skips it if a
  // flag is already pending); other harmful text as a keyword flag.
  if (selfHarm) {
    if (live) after(() => flagSelfHarm({ postId }));
  } else if (textMod.flagged) {
    await queueKeywordFlag(postId, textMod.reasons.join(", "), textMod.riskLevel);
  }

  // Published from a draft: a new chapter for story (or thread) followers
  // (each post is pushed at most once, so later edits don't push again).
  if ((story || series.series_slug) && live) {
    after(() => pushNewChapter(postId));
  }

  // Mentions: on a post that was already live, only the ones the edit
  // added; going live from a draft, all of them (and its quote).
  if (live) {
    const before = wasLive ? `${current.title ?? ""} ${current.content ?? ""}` : undefined;
    after(() => notifyPostLive(ctx.userId, postId, `${title} ${content}`, before));
  }

  revalidatePath(`/post/${postId}`);
  if (story) revalidatePath(`/story/${story.id}`);
  return { success: true, data: { id: postId, revision } };
}

/** Owners delete their own posts (RLS still allows this directly). */
export async function deletePost(
  ctx: WriteContext,
  postId: string,
): Promise<{ success: true } | WriteFailure> {
  if (typeof postId !== "string" || !UUID_RE.test(postId)) {
    return failure("Post not found", 404);
  }
  const existing = await postOwner(postId);
  if (!existing || existing.ownerId !== ctx.userId) {
    return failure("You can only delete your own posts", 403);
  }

  const { error } = await createAdminClient().from("fragments").delete().eq("id", postId);
  if (error) {
    console.error("Error deleting fragment:", error);
    return failure("Failed to delete post", 500);
  }
  revalidatePath("/explore");
  return { success: true };
}

/**
 * A post is live (new, published from a draft, or edited): notify the
 * people it mentions (only newly added ones when `previous` is given) and,
 * the first time, a quoted post's author. Shared with the scheduled
 * publishing cron. Never throws.
 */
export async function notifyPostLive(
  writerId: string,
  postId: string,
  text: string,
  previous?: string,
): Promise<void> {
  try {
    await notifyMentions({ writerId, postId, content: text, previous });
    if (previous === undefined) await notifyQuote(writerId, postId);
  } catch (error) {
    console.error("[posts] live notifications failed:", error);
  }
}

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/supabase/admin";
import { readingRateLimiter, writeRateLimiter } from "@/utils/rate-limit";
import { moderateText } from "@/utils/text-moderation";
import { checkCanWrite, failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";
import { checkCommunityPosting } from "@/lib/server/posts";
import { shownProfileColour, type ProfileColourId } from "@ostracon/shared/profile-colours";
import { supporterIds } from "@/lib/server/profiles";
import { ARCHIVED_VISIBILITY } from "@ostracon/shared/post-rules";
import { countOrNull } from "@ostracon/shared/story-stats";
import { isOwnUpload, STORY_COVER_PREFIX } from "@ostracon/shared/message-rules";
import { r2PublicBases } from "@/lib/r2-url";
import {
  READ_THRESHOLD,
  clampPosition,
  isChapterLive,
  normaliseStoryFields,
  readerChapters,
  resumeTarget,
  sortChapters,
  type StoryFields,
  type StoryFieldsInput,
  type StoryStatus,
} from "@ostracon/shared/story-rules";

/**
 * Stories (migration 009). A story is a title, blurb, cover and status with
 * chapters, which are posts (fragments with story_id, post_type 'story');
 * chapters are written through src/lib/server/posts.ts. Shared by the server
 * actions (src/actions/story-actions.ts) and the JSON API (src/app/api/stories,
 * docs/api.md). Writes use the service role after the checks here; reads go
 * through the caller's client so row-level security applies. Server only.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type StoryResult<T> = { success: true; data: T } | WriteFailure;

export type StoryRow = {
  id: string;
  user_id: string;
  title: string;
  blurb: string | null;
  cover_url: string | null;
  cover_alt?: string | null;
  status: StoryStatus;
  is_nsfw: boolean;
  content_warning: string | null;
  community_id: string | null;
  /** getStoryView() and listUserStories() give null under 5: never shown (G.2). */
  read_count: number | null;
  created_at: string;
  updated_at: string;
};

const STORY_COLUMNS =
  "id, user_id, title, blurb, cover_url, cover_alt, status, is_nsfw, content_warning, community_id, read_count, created_at, updated_at";

/** The writer's own story with the service role, or null. */
async function ownStory(userId: string, storyId: string): Promise<StoryRow | null> {
  if (typeof storyId !== "string" || !UUID_RE.test(storyId)) return null;
  const { data } = await createAdminClient()
    .from("stories")
    .select(STORY_COLUMNS)
    .eq("id", storyId)
    .maybeSingle();
  if (!data || data.user_id !== userId) return null;
  return data as StoryRow;
}

/** Checks shared by create and update: community, cover, text. */
async function checkFields(
  ctx: WriteContext,
  fields: StoryFields,
  before: StoryRow | null,
): Promise<WriteFailure | null> {
  if (fields.communityId && fields.communityId !== before?.community_id) {
    const refused = await checkCommunityPosting(ctx, fields.communityId);
    if (refused) return refused;
  }
  if (fields.coverUrl && fields.coverUrl !== before?.cover_url) {
    // Covers are free for everyone (F.31): no Ostracon+ check. Only the writer's own upload through /api/upload (checked by
    // Sightengine before it was stored).
    if (!isOwnUpload(fields.coverUrl, r2PublicBases(), STORY_COVER_PREFIX, ctx.userId)) {
      return failure("Upload the cover through the story form", 400);
    }
  }
  const mod = moderateText(`${fields.title} ${fields.blurb ?? ""}`);
  if (mod.flagged && mod.riskLevel === "high") {
    return failure("That title or blurb can't be used", 400);
  }
  return null;
}

/** The title or blurb itself needs the NSFW flag (as posts do). */
function textNeedsNsfw(fields: StoryFields): boolean {
  return moderateText(`${fields.title} ${fields.blurb ?? ""}`).nsfw;
}

/**
 * Chapters take the story's content warning, community and NSFW flag (a
 * chapter whose own text needs the flag keeps it).
 */
async function syncChapters(story: StoryRow): Promise<void> {
  const admin = createAdminClient();
  const { data: chapters, error } = await admin
    .from("fragments")
    .select("id, title, content, is_nsfw, content_warning, community_id")
    .eq("story_id", story.id)
    // Archived chapters (their community was deleted) don't join a new one.
    .neq("visibility", ARCHIVED_VISIBILITY);
  if (error) {
    console.error("[stories] chapter sync read failed:", error);
    return;
  }
  for (const c of chapters ?? []) {
    const isNsfw =
      story.is_nsfw || moderateText(`${c.title ?? ""} ${c.content ?? ""}`).nsfw;
    if (
      c.is_nsfw === isNsfw &&
      c.content_warning === story.content_warning &&
      c.community_id === story.community_id
    ) {
      continue;
    }
    const { error: updateError } = await admin
      .from("fragments")
      .update({
        is_nsfw: isNsfw,
        content_warning: story.content_warning,
        community_id: story.community_id,
      })
      .eq("id", c.id);
    if (updateError) console.error("[stories] chapter sync failed:", updateError);
  }
}

export async function createStory(
  ctx: WriteContext,
  input: StoryFieldsInput,
): Promise<StoryResult<{ id: string }>> {
  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) return failure("Too many requests. Please slow down.", 429);
  const blocked = await checkCanWrite(ctx.userId);
  if (blocked) return blocked;

  const parsed = normaliseStoryFields(input);
  if (!parsed.ok) return failure(parsed.error, 400);
  const fields = parsed.value;
  const refused = await checkFields(ctx, fields, null);
  if (refused) return refused;

  const { data, error } = await createAdminClient()
    .from("stories")
    .insert({
      user_id: ctx.userId,
      title: fields.title,
      blurb: fields.blurb,
      cover_url: fields.coverUrl,
      cover_alt: fields.coverAlt,
      status: fields.status,
      is_nsfw: fields.isNsfw || textNeedsNsfw(fields),
      content_warning: fields.contentWarning,
      community_id: fields.communityId,
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error("[stories] create failed:", error);
    return failure("Failed to create story", 500);
  }
  return { success: true, data: { id: data.id as string } };
}

/** Fields left out keep their value. */
export async function updateStory(
  ctx: WriteContext,
  storyId: string,
  input: StoryFieldsInput,
): Promise<StoryResult<{ id: string }>> {
  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) return failure("Too many requests. Please slow down.", 429);
  const blocked = await checkCanWrite(ctx.userId);
  if (blocked) return blocked;

  const before = await ownStory(ctx.userId, storyId);
  if (!before) return failure("Story not found", 404);

  const has = (k: keyof StoryFieldsInput) => input && Object.prototype.hasOwnProperty.call(input, k);
  const parsed = normaliseStoryFields({
    title: has("title") ? input.title : before.title,
    blurb: has("blurb") ? input.blurb : before.blurb,
    status: has("status") ? input.status : before.status,
    isNsfw: has("isNsfw") ? input.isNsfw : before.is_nsfw,
    contentWarning: has("contentWarning") ? input.contentWarning : before.content_warning,
    communityId: has("communityId") ? input.communityId : before.community_id,
    coverUrl: has("coverUrl") ? input.coverUrl : before.cover_url,
    // A new cover starts without the old one's description.
    coverAlt: has("coverAlt")
      ? input.coverAlt
      : has("coverUrl") && input.coverUrl !== before.cover_url
        ? null
        : (before.cover_alt ?? null),
  });
  if (!parsed.ok) return failure(parsed.error, 400);
  const fields = parsed.value;
  const refused = await checkFields(ctx, fields, before);
  if (refused) return refused;

  const { data, error } = await createAdminClient()
    .from("stories")
    .update({
      title: fields.title,
      blurb: fields.blurb,
      cover_url: fields.coverUrl,
      cover_alt: fields.coverAlt,
      status: fields.status,
      is_nsfw: fields.isNsfw || textNeedsNsfw(fields),
      content_warning: fields.contentWarning,
      community_id: fields.communityId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", storyId)
    .select(STORY_COLUMNS)
    .single();
  if (error || !data) {
    console.error("[stories] update failed:", error);
    return failure("Failed to update story", 500);
  }

  const after = data as StoryRow;
  if (
    after.is_nsfw !== before.is_nsfw ||
    after.content_warning !== before.content_warning ||
    after.community_id !== before.community_id
  ) {
    await syncChapters(after);
  }
  revalidatePath(`/story/${storyId}`);
  return { success: true, data: { id: storyId } };
}

/** Deletes the story and every chapter in it. */
export async function deleteStory(
  ctx: WriteContext,
  storyId: string,
): Promise<{ success: true } | WriteFailure> {
  const story = await ownStory(ctx.userId, storyId);
  if (!story) return failure("Story not found", 404);
  const { error } = await createAdminClient().from("stories").delete().eq("id", storyId);
  if (error) {
    console.error("[stories] delete failed:", error);
    return failure("Failed to delete story", 500);
  }
  revalidatePath("/explore");
  return { success: true };
}

/** Put the chapters in this order: every chapter of the story, once each. */
export async function reorderChapters(
  ctx: WriteContext,
  storyId: string,
  chapterIds: unknown,
): Promise<{ success: true } | WriteFailure> {
  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) return failure("Too many requests. Please slow down.", 429);
  const story = await ownStory(ctx.userId, storyId);
  if (!story) return failure("Story not found", 404);
  if (
    !Array.isArray(chapterIds) ||
    chapterIds.length > 2000 ||
    !chapterIds.every((id) => typeof id === "string" && UUID_RE.test(id))
  ) {
    return failure("chapterIds must be a list of chapter ids", 400);
  }
  const { error } = await createAdminClient().rpc("reorder_story_chapters", {
    p_story_id: storyId,
    p_chapter_ids: chapterIds,
  });
  if (error) {
    if (error.code === "22023") return failure("List every chapter of the story exactly once", 400);
    console.error("[stories] reorder failed:", error);
    return failure("Failed to reorder chapters", 500);
  }
  revalidatePath(`/story/${storyId}`);
  return { success: true };
}

/** Follow or unfollow: a push when a new chapter goes live. */
export async function setStoryFollow(
  ctx: WriteContext,
  storyId: string,
  follow: boolean,
): Promise<{ success: true; following: boolean } | WriteFailure> {
  if (typeof storyId !== "string" || !UUID_RE.test(storyId)) {
    return failure("Story not found", 404);
  }
  const blocked = await checkCanWrite(ctx.userId);
  if (blocked) return blocked;
  const { success: allowed } = await writeRateLimiter.limit(ctx.userId);
  if (!allowed) return failure("Too many requests. Please slow down.", 429);

  if (follow) {
    // As the user: the story must be visible to them.
    const { data: story } = await ctx.supabase
      .from("stories")
      .select("id, user_id")
      .eq("id", storyId)
      .maybeSingle();
    if (!story) return failure("Story not found", 404);
    if (story.user_id === ctx.userId) return failure("You can't follow your own story", 400);
    const { error } = await createAdminClient()
      .from("story_follows")
      .insert({ user_id: ctx.userId, story_id: storyId });
    if (error && error.code !== "23505") {
      console.error("[stories] follow failed:", error);
      return failure("Failed to follow story", 500);
    }
    return { success: true, following: true };
  }

  const { error } = await createAdminClient()
    .from("story_follows")
    .delete()
    .eq("user_id", ctx.userId)
    .eq("story_id", storyId);
  if (error) {
    console.error("[stories] unfollow failed:", error);
    return failure("Failed to unfollow story", 500);
  }
  return { success: true, following: false };
}

export type ReadingProgress = {
  chapterId: string | null;
  position: number;
  readChapterIds: string[];
};

/**
 * Save where the reader is in a chapter they can see (0 = top, 1 = end).
 * Reaching the end (or read: true) marks the chapter read.
 */
export async function saveReadingProgress(
  ctx: WriteContext,
  storyId: string,
  input: { chapterId?: unknown; position?: unknown; read?: unknown },
): Promise<{ success: true; read: boolean } | WriteFailure> {
  if (typeof storyId !== "string" || !UUID_RE.test(storyId)) {
    return failure("Story not found", 404);
  }
  const chapterId = input?.chapterId;
  if (typeof chapterId !== "string" || !UUID_RE.test(chapterId)) {
    return failure("chapterId is required", 400);
  }
  if (input.read !== undefined && typeof input.read !== "boolean") {
    return failure("read must be true or false", 400);
  }
  const { success: allowed } = await readingRateLimiter.limit(ctx.userId);
  if (!allowed) return failure("Too many requests. Please slow down.", 429);

  // As the user: only a live chapter of this story they can see.
  const { data: chapter } = await ctx.supabase
    .from("fragments")
    .select("id, story_id, is_draft, published_at, deleted_at, chapter_position")
    .eq("id", chapterId)
    .maybeSingle();
  if (!chapter || chapter.story_id !== storyId || !isChapterLive(chapter)) {
    return failure("Chapter not found", 404);
  }

  const position = clampPosition(input.position);
  const admin = createAdminClient();
  const { error } = await admin.from("story_progress").upsert(
    {
      user_id: ctx.userId,
      story_id: storyId,
      fragment_id: chapterId,
      position,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,story_id" },
  );
  if (error) {
    console.error("[stories] progress failed:", error);
    return failure("Couldn't save your place", 500);
  }

  const read = input.read === true || position >= READ_THRESHOLD;
  if (read) {
    const { error: readError } = await admin
      .from("story_chapter_reads")
      .upsert(
        { user_id: ctx.userId, fragment_id: chapterId, story_id: storyId },
        { onConflict: "user_id,fragment_id", ignoreDuplicates: true },
      );
    if (readError) console.error("[stories] read mark failed:", readError);
  }
  return { success: true, read };
}

/** The viewer's place in a story (their own rows, read as them). */
export async function readingProgress(
  supabase: SupabaseClient,
  userId: string,
  storyId: string,
): Promise<ReadingProgress> {
  const [{ data: progress }, { data: reads }] = await Promise.all([
    supabase
      .from("story_progress")
      .select("fragment_id, position")
      .eq("user_id", userId)
      .eq("story_id", storyId)
      .maybeSingle(),
    supabase
      .from("story_chapter_reads")
      .select("fragment_id")
      .eq("user_id", userId)
      .eq("story_id", storyId),
  ]);
  return {
    chapterId: (progress?.fragment_id as string | null) ?? null,
    position: Number(progress?.position ?? 0),
    readChapterIds: (reads ?? []).map((r) => r.fragment_id as string),
  };
}

export type ChapterSummary = {
  id: string;
  title: string | null;
  chapter_position: number | null;
  /** Also true while it's scheduled (scheduled_for set). */
  is_draft: boolean;
  scheduled_for: string | null;
  published_at: string | null;
  deleted_at: string | null;
  created_at: string | null;
  comments_open: boolean | null;
  /** Stored when the chapter is saved (migration 011); null if older. */
  word_count?: number | null;
  /** "archived": its community was deleted, only the author gets it (migration 037). */
  visibility?: string | null;
};

export type StoryView = {
  story: StoryRow;
  author: {
    id: string;
    username: string;
    display_name: string | null;
    avatar_url: string | null;
    is_verified: boolean | null;
    /** An Ostracon+ supporter (the rosette after their name). */
    supporter: boolean;
    /** Their profile colour, while they're a supporter. */
    profileColour: ProfileColourId | null;
  } | null;
  community: { id: string; name: string; display_name: string | null } | null;
  isOwner: boolean;
  /** Everything the viewer can see, in order (owners: drafts and scheduled too). */
  chapters: ChapterSummary[];
  /** What readers see: live chapters, numbered. */
  readerChapters: (ChapterSummary & { number: number })[];
  following: boolean;
  /** How many people follow the story; null under 5 (G.2). */
  followerCount: number | null;
  progress: ReadingProgress;
  resume: { chapterId: string; number: number; position: number; started: boolean } | null;
};

/** A story as the viewer may see it (row-level security), or null. */
export async function getStoryView(
  supabase: SupabaseClient,
  viewerId: string | null,
  storyId: string,
): Promise<StoryView | null> {
  if (typeof storyId !== "string" || !UUID_RE.test(storyId)) return null;
  const { data: story } = await supabase
    .from("stories")
    .select(STORY_COLUMNS)
    .eq("id", storyId)
    .maybeSingle();
  if (!story) return null;
  const row = story as StoryRow;

  const [{ data: author }, { data: community }, { data: chapters }, follow, progress, supporters] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id, username, display_name, avatar_url, is_verified, profile_colour")
        .eq("id", row.user_id)
        .maybeSingle(),
      row.community_id
        ? supabase
            .from("communities")
            .select("id, name, display_name")
            .eq("id", row.community_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("fragments")
        .select("id, title, chapter_position, is_draft, scheduled_for, published_at, deleted_at, created_at, comments_open, word_count, visibility")
        .eq("story_id", storyId)
        .order("chapter_position", { ascending: true })
        .limit(2000),
      viewerId && viewerId !== row.user_id
        ? supabase
            .from("story_follows")
            .select("story_id")
            .eq("user_id", viewerId)
            .eq("story_id", storyId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      viewerId
        ? readingProgress(supabase, viewerId, storyId)
        : Promise.resolve({ chapterId: null, position: 0, readChapterIds: [] }),
      supporterIds([row.user_id]),
    ]);

  // story_follows shows each user only their own rows; the viewer can see
  // this story (the read above), so count its followers as the server.
  const { count: followerCount } = await createAdminClient()
    .from("story_follows")
    .select("story_id", { count: "exact", head: true })
    .eq("story_id", storyId);

  const all = sortChapters((chapters ?? []) as ChapterSummary[]);
  const live = readerChapters(all);
  const target = resumeTarget(
    live,
    progress.chapterId ? { fragment_id: progress.chapterId, position: progress.position } : null,
    new Set(progress.readChapterIds),
  );

  return {
    story: { ...row, read_count: countOrNull(Number(row.read_count ?? 0)) },
    author: author
      ? {
          id: author.id as string,
          username: author.username as string,
          display_name: (author.display_name as string | null) ?? null,
          avatar_url: (author.avatar_url as string | null) ?? null,
          is_verified: (author.is_verified as boolean | null) ?? null,
          supporter: supporters.has(row.user_id),
          profileColour: shownProfileColour(author.profile_colour, supporters.has(row.user_id)),
        }
      : null,
    community: (community as StoryView["community"]) ?? null,
    isOwner: viewerId === row.user_id,
    chapters: all,
    readerChapters: live,
    following: !!follow.data,
    followerCount: countOrNull(followerCount),
    progress,
    resume: target
      ? {
          chapterId: target.chapter.id,
          number: target.chapter.number,
          position: target.position,
          started: target.started,
        }
      : null,
  };
}

export type StoryListItem = StoryRow & {
  chapterCount: number;
  /**
   * The last chapter's "Allow reposts" as the viewer sees it (null: no
   * chapters yet). The Write screen starts a new chapter's switch here
   * (chapterAllowReposts, F.31), as the server does when it's left out.
   */
  lastChapterAllowsReposts: boolean | null;
};

/**
 * A user's stories the viewer can see, newest activity first, with the
 * number of chapters the viewer can read.
 */
export async function listUserStories(
  supabase: SupabaseClient,
  userId: string,
): Promise<StoryListItem[]> {
  if (!UUID_RE.test(userId)) return [];
  const { data: stories } = await supabase
    .from("stories")
    .select(STORY_COLUMNS)
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(200);
  const rows = (stories ?? []) as StoryRow[];
  if (rows.length === 0) return [];
  const { data: chapters } = await supabase
    .from("fragments")
    .select("id, story_id, chapter_position, is_draft, published_at, deleted_at, allow_reposts")
    .in(
      "story_id",
      rows.map((s) => s.id),
    );
  const counts = new Map<string, number>();
  // The last chapter (highest position, not deleted; drafts count, as on
  // the server's previousChapterAllowsReposts in src/lib/server/posts.ts).
  const last = new Map<string, { position: number; allowReposts: boolean | null }>();
  for (const c of chapters ?? []) {
    const storyId = c.story_id as string;
    if (!c.deleted_at && typeof c.chapter_position === "number") {
      const seen = last.get(storyId);
      if (!seen || c.chapter_position > seen.position) {
        const allow = (c as { allow_reposts?: boolean | null }).allow_reposts;
        last.set(storyId, { position: c.chapter_position, allowReposts: typeof allow === "boolean" ? allow : null });
      }
    }
    if (!isChapterLive(c as { id: string; chapter_position: number | null })) continue;
    counts.set(storyId, (counts.get(storyId) ?? 0) + 1);
  }
  return rows.map((s) => ({
    ...s,
    read_count: countOrNull(Number(s.read_count ?? 0)),
    chapterCount: counts.get(s.id) ?? 0,
    lastChapterAllowsReposts: last.get(s.id)?.allowReposts ?? null,
  }));
}

/**
 * Hidden only because it's NSFW and the viewer hasn't opted in? (Says so
 * instead of "not found".)
 */
export async function isHiddenNsfwStory(storyId: string): Promise<boolean> {
  if (!UUID_RE.test(storyId)) return false;
  const admin = createAdminClient();
  const { data } = await admin.from("stories").select("is_nsfw").eq("id", storyId).maybeSingle();
  if (!data?.is_nsfw) return false;
  const { data: live } = await admin
    .from("fragments")
    .select("id, chapter_position, is_draft, published_at, deleted_at, visibility")
    .eq("story_id", storyId)
    .in("visibility", ["public", "ghost"]);
  return (live ?? []).some((c) => isChapterLive(c as { id: string; chapter_position: number | null }));
}

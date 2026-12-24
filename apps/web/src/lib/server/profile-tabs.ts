import type { SupabaseClient } from "@supabase/supabase-js";
import type { ScheduledPage, ScheduledPost } from "@ostracon/shared/scheduled";
import {
  decodeProfileCursor,
  draftKind,
  encodeProfileCursor,
  type DraftDetail,
  type DraftSummary,
  type DraftsPage,
  type ReactedPage,
} from "@ostracon/shared/profile-tabs";

/**
 * The Drafts and Reacted profile tabs (migrations 020 and 024), read as the
 * caller so row-level security applies: Drafts (your fragments with
 * is_draft, posts and story chapters, most recently changed first, only
 * ever yours) and Reacted (posts someone reacted to, newest reaction
 * first: my_reacted_posts for yours, profile_reacted_posts for anyone's,
 * which is empty unless they show it and their profile is visible to you).
 * Used by the web's profile and Drafts pages and GET /api/me/drafts, /api/me/drafts/:id,
 * /api/me/reacted and /api/users/:id/reacted (docs/api.md). Server only.
 */

const DRAFT_COLUMNS =
  "id, title, content, story_id, series_slug, series_title, community_id, created_at, updated_at";

type DraftRow = {
  id: string;
  title: string | null;
  content: string | null;
  story_id: string | null;
  series_slug: string | null;
  series_title: string | null;
  community_id: string | null;
  created_at: string | null;
  updated_at: string | null;
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };

/** The start of a post's text without markup (posts are stored as HTML). */
export function draftExcerpt(html: string | null | undefined, max = 200): string {
  const text = (html ?? "")
    .replace(/<(br|\/p|\/h\d|\/li|\/blockquote)\b[^>]*>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#39|[a-z]+);/gi, (m, e: string) => ENTITIES[e.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

async function storyTitles(supabase: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const { data } = await supabase.from("stories").select("id, title").in("id", unique);
  return new Map(((data ?? []) as { id: string; title: string }[]).map((s) => [s.id, s.title]));
}

function summary(row: DraftRow, stories: Map<string, string>): DraftSummary {
  const created = row.created_at ?? new Date(0).toISOString();
  return {
    id: row.id,
    kind: draftKind(row),
    title: row.title?.trim() || null,
    excerpt: draftExcerpt(row.content),
    storyId: row.story_id,
    storyTitle: row.story_id ? (stories.get(row.story_id) ?? null) : null,
    seriesTitle: row.series_title,
    seriesSlug: row.series_slug,
    communityId: row.community_id,
    createdAt: created,
    updatedAt: row.updated_at ?? created,
  };
}

/** Your drafts, most recently changed first, keyset-paged. */
export async function listDrafts(
  supabase: SupabaseClient,
  userId: string,
  options: { cursor?: string | null; limit?: number } = {},
): Promise<DraftsPage> {
  const limit = options.limit ?? 20;
  const mine = (columns: string, count?: { count: "exact"; head: true }) =>
    supabase
      .from("fragments")
      .select(columns, count)
      .eq("user_id", userId)
      .eq("is_draft", true)
      // Scheduled posts aren't drafts.
      .is("scheduled_for", null)
      .is("deleted_at", null);
  let query = mine(DRAFT_COLUMNS)
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit + 1);
  const cursor = decodeProfileCursor(options.cursor);
  if (cursor) {
    query = query.or(`updated_at.lt."${cursor.at}",and(updated_at.eq."${cursor.at}",id.lt.${cursor.id})`);
  }
  // How many in all (Write's "Drafts" link): only with the first page.
  const [{ data, error }, counted] = await Promise.all([
    query,
    cursor ? Promise.resolve(null) : mine("id", { count: "exact", head: true }),
  ]);
  if (error) throw new Error(`drafts: ${error.message}`);
  const rows = (data ?? []) as unknown as DraftRow[];
  const page = rows.slice(0, limit);
  const stories = await storyTitles(supabase, page.map((r) => r.story_id).filter((id): id is string => !!id));
  const drafts = page.map((r) => summary(r, stories));
  const last = drafts[drafts.length - 1];
  return {
    drafts,
    nextCursor: rows.length > limit && last ? encodeProfileCursor({ at: last.updatedAt, id: last.id }) : null,
    ...(counted && !counted.error && typeof counted.count === "number" ? { total: counted.count } : {}),
  };
}

/**
 * Everything you've scheduled, soonest first, keyset-paged: posts, threads
 * and chapters (the Scheduled section of Drafts, G.1).
 */
export async function listScheduled(
  supabase: SupabaseClient,
  userId: string,
  options: { cursor?: string | null; limit?: number } = {},
): Promise<ScheduledPage> {
  const limit = options.limit ?? 20;
  const mine = (columns: string, count?: { count: "exact"; head: true }) =>
    supabase
      .from("fragments")
      .select(columns, count)
      // (An anonymous post keeps its writer's id until it's up.)
      .eq("user_id", userId)
      .eq("is_draft", true)
      .not("scheduled_for", "is", null)
      .is("deleted_at", null);
  let query = mine(`${DRAFT_COLUMNS}, scheduled_for, revision`)
    .order("scheduled_for", { ascending: true })
    .order("id", { ascending: true })
    .limit(limit + 1);
  const cursor = decodeProfileCursor(options.cursor);
  if (cursor) {
    query = query.or(`scheduled_for.gt."${cursor.at}",and(scheduled_for.eq."${cursor.at}",id.gt.${cursor.id})`);
  }
  const [{ data, error }, { count, error: countError }] = await Promise.all([
    query,
    mine("id", { count: "exact", head: true }),
  ]);
  if (error || countError) throw new Error(`scheduled: ${(error ?? countError)!.message}`);
  const rows = (data ?? []) as unknown as (DraftRow & { scheduled_for: string; revision: number })[];
  const page = rows.slice(0, limit);
  const communityIds = [...new Set(page.map((r) => r.community_id).filter((id): id is string => !!id))];
  const [stories, communities] = await Promise.all([
    storyTitles(supabase, page.map((r) => r.story_id).filter((id): id is string => !!id)),
    communityIds.length
      ? supabase.from("communities").select("id, name, display_name").in("id", communityIds)
      : Promise.resolve({ data: [] }),
  ]);
  const names = new Map(
    ((communities.data ?? []) as { id: string; name: string; display_name: string | null }[]).map((c) => [
      c.id,
      c.display_name || c.name,
    ]),
  );
  const scheduled: ScheduledPost[] = page.map((r) => ({
    ...summary(r, stories),
    scheduledFor: r.scheduled_for,
    communityName: r.community_id ? (names.get(r.community_id) ?? null) : null,
    revision: r.revision,
  }));
  const last = scheduled[scheduled.length - 1];
  return {
    scheduled,
    nextCursor: rows.length > limit && last ? encodeProfileCursor({ at: last.scheduledFor, id: last.id }) : null,
    total: count ?? scheduled.length,
  };
}

/** One of your drafts with everything the composer needs, or null. */
export async function getDraft(supabase: SupabaseClient, userId: string, id: string): Promise<DraftDetail | null> {
  const { data } = await supabase
    .from("fragments")
    .select(
      `${DRAFT_COLUMNS}, comments_open, reactions_open, is_nsfw, is_anonymous, visibility, content_warning, series_position, allow_reposts, quote_of, is_sensitive, revision, user_id, is_draft, scheduled_for, deleted_at`,
    )
    .eq("id", id)
    .maybeSingle();
  const row = data as
    | (DraftRow & {
        comments_open: boolean | null;
        reactions_open: boolean | null;
        is_nsfw: boolean | null;
        is_anonymous: boolean | null;
        visibility: DraftDetail["visibility"] | null;
        content_warning: string | null;
        series_position: number | null;
        allow_reposts: boolean | null;
        quote_of: string | null;
        is_sensitive: boolean | null;
        revision: number;
        user_id: string;
        is_draft: boolean | null;
        scheduled_for: string | null;
        deleted_at: string | null;
      })
    | null;
  if (!row || row.user_id !== userId || !row.is_draft || row.scheduled_for || row.deleted_at) return null;

  const [stories, tags] = await Promise.all([
    storyTitles(supabase, row.story_id ? [row.story_id] : []),
    // The column is tags.tag (there's no tags.name).
    supabase.from("fragments_tags").select("tags:tag_id (tag)").eq("fragment_id", id),
  ]);
  const tagNames = ((tags.data ?? []) as { tags: { tag: string } | { tag: string }[] | null }[])
    .flatMap((t) => (Array.isArray(t.tags) ? t.tags : t.tags ? [t.tags] : []))
    .map((t) => t.tag)
    .filter(Boolean);

  return {
    ...summary(row, stories),
    content: row.content ?? "",
    commentsOpen: row.comments_open ?? true,
    reactionsOpen: row.reactions_open ?? true,
    isNsfw: !!row.is_nsfw,
    isAnonymous: !!row.is_anonymous,
    visibility: row.visibility ?? "public",
    contentWarning: row.content_warning,
    seriesPosition: row.series_position,
    // The sharing choices it was saved with (F.30): never back to the default.
    allowReposts: row.allow_reposts !== false,
    quoteOf: row.quote_of ?? null,
    isSensitive: !!row.is_sensitive,
    revision: row.revision,
    tags: tagNames,
  };
}

/**
 * Whether other people see this person's Reacted tab ("Show posts I've
 * reacted to", on unless they turned it off). False on any error.
 */
export async function reactedShown(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("reacted_posts_shown", { p_user_id: userId });
  if (error) {
    console.error("[reacted] shown:", error);
    return false;
  }
  return data === true;
}

/**
 * Posts reacted to, newest reaction first, keyset-paged: yours, or with
 * `userId` someone else's (empty unless the database lets you see it).
 */
export async function listReacted(
  supabase: SupabaseClient,
  options: { cursor?: string | null; limit?: number; userId?: string } = {},
): Promise<ReactedPage> {
  const limit = options.limit ?? 20;
  const cursor = decodeProfileCursor(options.cursor);
  const page = { p_before_at: cursor?.at ?? null, p_before_id: cursor?.id ?? null, p_limit: limit + 1 };
  const { data, error } = options.userId
    ? await supabase.rpc("profile_reacted_posts", { p_user_id: options.userId, ...page })
    : await supabase.rpc("my_reacted_posts", page);
  if (error) throw new Error(`reacted: ${error.message}`);
  const rows = ((data ?? []) as { fragment_id: string; reaction_key: string; reacted_at: string }[]).map((r) => ({
    postId: r.fragment_id,
    reaction: r.reaction_key,
    reactedAt: r.reacted_at,
  }));
  const items = rows.slice(0, limit);
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeProfileCursor({ at: last.reactedAt, id: last.postId }) : null,
  };
}

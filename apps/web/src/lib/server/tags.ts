/* eslint-disable @typescript-eslint/no-explicit-any -- rows from embeds */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { FeedPost } from "@ostracon/shared/feeds";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";
import { loadPostsByIds } from "@/lib/server/feeds";
import { getSocialFilter } from "@/utils/social-filter";
import { resolveTagFilters } from "@/utils/tag-filter";

/** Tags list the latest 40 posts, as in the app (apps/mobile/src/api/search.ts taggedPostIds). */
export const TAG_PAGE_LIMIT = 40;

export type TagPage = { tag: { tag: string; slug: string } | null; posts: FeedPost[] };

/**
 * A tag's page (/tag/:slug): its latest published posts, newest first, as
 * the viewer may see them. Adult tags (category `kink`) need the NSFW
 * opt-in, as in search; people you've blocked or muted, NSFW posts without
 * the opt-in and posts with your blocked tags are left out. Server only.
 */
export async function loadTagPage(
  supabase: SupabaseClient,
  userId: string,
  slug: string,
  limit = TAG_PAGE_LIMIT,
): Promise<TagPage> {
  const [{ data: tag }, priv, social] = await Promise.all([
    supabase.from("tags").select("id, tag, slug, category").eq("slug", slug).maybeSingle(),
    supabase.from("profile_private").select("settings, show_nsfw").eq("user_id", userId).maybeSingle(),
    getSocialFilter(supabase, userId),
  ]);
  const showNsfw = !!(priv.data as any)?.show_nsfw;
  if (!tag || ((tag as any).category === "kink" && !showNsfw)) return { tag: null, posts: [] };
  const found = { tag: (tag as any).tag as string, slug: (tag as any).slug as string };

  const { data: links } = await supabase
    .from("fragments_tags")
    .select("fragment_id")
    .eq("tag_id", (tag as any).id)
    .limit(200);
  const ids = ((links ?? []) as { fragment_id: string }[]).map((r) => r.fragment_id);
  if (ids.length === 0) return { tag: found, posts: [] };

  const { data: rows } = await supabase
    .from("fragments")
    .select("id, user_id, is_nsfw")
    .in("id", ids)
    .eq("is_draft", false)
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .order("published_at", { ascending: false })
    .limit(limit * 2);
  const hidden = new Set(social.hiddenUserIds);
  const candidates = ((rows ?? []) as { id: string; user_id: string; is_nsfw: boolean | null }[]).filter(
    (r) => (isAnonymousAuthor(r.user_id) || !hidden.has(r.user_id)) && (showNsfw || !r.is_nsfw),
  );
  const settings = ((priv.data as any)?.settings ?? {}) as { content_tag_blocklist?: unknown };
  const blocklist = Array.isArray(settings.content_tag_blocklist)
    ? settings.content_tag_blocklist.filter((t): t is string => typeof t === "string")
    : [];
  const { blockedIds } = await resolveTagFilters(
    supabase,
    candidates.map((r) => r.id),
    blocklist,
    [],
  );
  const shown = candidates.filter((r) => !blockedIds.has(r.id)).slice(0, limit).map((r) => r.id);
  return { tag: found, posts: await loadPostsByIds(supabase, userId, shown) };
}

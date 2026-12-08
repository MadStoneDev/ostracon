import type { SupabaseClient } from "@supabase/supabase-js";
import { MOCK_MISSING_ENDPOINTS } from "@/config";
import { ANONYMOUS_USER_ID, isAnonymousAuthor } from "@/lib/shared/anonymous";
import { SEARCH_ALL_LIMIT, SEARCH_TAB_LIMIT, excerptAround, htmlToPlainText, ilikePattern, type SearchTab } from "@/lib/shared/search";
import { appSafeTags } from "@/lib/tags";
import { ApiError, type Api } from "./http";

/** The web's search result shapes (src/lib/server/search.ts). */
export type PersonResult = { id: string; username: string; displayName: string | null; avatarUrl: string | null; bio: string | null };
export type PostResult = {
  id: string;
  author: { username: string; displayName: string | null } | null;
  title: string | null;
  excerpt: string;
  publishedAt: string | null;
  postType: string;
  contentWarning: string | null;
  isNsfw: boolean;
};
export type StoryResult = {
  id: string;
  title: string;
  blurb: string | null;
  coverUrl: string | null;
  status: string;
  author: { username: string; displayName: string | null } | null;
  chapters: number;
};
export type CommunityResult = { id: string; name: string; displayName: string; description: string | null; avatarUrl: string | null; memberCount: number };
export type TagResult = { id: string; tag: string; slug: string; usageCount: number; category?: string | null };
export type SearchResults = {
  people: PersonResult[];
  posts: PostResult[];
  stories: StoryResult[];
  communities: CommunityResult[];
  tags: TagResult[];
  more: Partial<Record<Exclude<SearchTab, "all">, boolean>>;
};

/**
 * GET /api/search (docs/WEB-CHANGES-NEEDED.md #8): the web's loadSearch as
 * a route. Until it exists, a simpler direct version stands in (dev only).
 * Either way, explicit tags are dropped here.
 */
export async function search(
  api: Api,
  supabase: SupabaseClient,
  viewerId: string,
  showNsfw: boolean,
  query: string,
  tab: SearchTab,
): Promise<SearchResults> {
  let results: SearchResults;
  try {
    results = await api.get<SearchResults>(`/api/search?q=${encodeURIComponent(query)}&tab=${tab}&client=app`);
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 404 && MOCK_MISSING_ENDPOINTS)) throw e;
    results = await directSearch(supabase, viewerId, showNsfw, query, tab);
  }
  return { ...results, tags: appSafeTags(results.tags ?? []) };
}

async function directSearch(
  supabase: SupabaseClient,
  viewerId: string,
  showNsfw: boolean,
  query: string,
  tab: SearchTab,
): Promise<SearchResults> {
  const pattern = ilikePattern(query);
  const limit = (tab === "all" ? SEARCH_ALL_LIMIT : SEARCH_TAB_LIMIT) + 1;
  const want = (k: Exclude<SearchTab, "all">) => tab === "all" || tab === k;
  const [blocked, blockedBy, muted] = await Promise.all([
    supabase.from("blocked_users").select("blocked_id").eq("blocker_id", viewerId),
    supabase.from("blocked_users").select("blocker_id").eq("blocked_id", viewerId),
    supabase.from("muted_users").select("muted_id").eq("muter_id", viewerId),
  ]);
  const hidden = new Set<string>([
    ...((blocked.data ?? []) as { blocked_id: string }[]).map((r) => r.blocked_id),
    ...((blockedBy.data ?? []) as { blocker_id: string }[]).map((r) => r.blocker_id),
    ...((muted.data ?? []) as { muted_id: string }[]).map((r) => r.muted_id),
  ]);
  const one = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? (x[0] ?? null) : x);
  const now = new Date().toISOString();

  const [people, posts, stories, communities, tags] = await Promise.all([
    want("people")
      ? supabase
          .from("profiles")
          .select("id, username, display_name, avatar_url, bio")
          .or(`username.ilike.${pattern},display_name.ilike.${pattern}`)
          .neq("id", ANONYMOUS_USER_ID)
          .order("username")
          .limit(limit + hidden.size)
          .then(({ data }) =>
            ((data ?? []) as { id: string; username: string; display_name: string | null; avatar_url: string | null; bio: string | null }[])
              .filter((p) => !hidden.has(p.id))
              .map((p) => ({ id: p.id, username: p.username, displayName: p.display_name, avatarUrl: p.avatar_url, bio: p.bio })),
          )
      : Promise.resolve([] as PersonResult[]),
    want("posts")
      ? supabase
          .from("fragments")
          .select("id, user_id, title, content, post_type, is_nsfw, content_warning, published_at, visibility, profiles:user_id (username, display_name)")
          .or(`content.ilike.${pattern},title.ilike.${pattern}`)
          .eq("is_draft", false)
          .eq("visibility", "public")
          .not("published_at", "is", null)
          .lte("published_at", now)
          .neq("post_type", "story")
          .order("published_at", { ascending: false })
          .limit(limit * 3)
          .then(({ data }) =>
            ((data ?? []) as Record<string, unknown>[])
              .filter((r) => (isAnonymousAuthor(r.user_id as string) || !hidden.has(r.user_id as string)) && (showNsfw || !r.is_nsfw))
              .map((r) => {
                const profile = one(r.profiles as { username: string; display_name: string | null } | null);
                const anonymous = isAnonymousAuthor(r.user_id as string);
                return {
                  id: r.id as string,
                  author: anonymous || !profile ? null : { username: profile.username, displayName: profile.display_name },
                  title: ((r.title as string | null) ?? "").trim() || null,
                  excerpt: excerptAround(htmlToPlainText(r.content as string), query, 180),
                  publishedAt: r.published_at as string,
                  postType: (r.post_type as string) ?? "vent",
                  contentWarning: (r.content_warning as string | null) ?? null,
                  isNsfw: !!r.is_nsfw,
                };
              }),
          )
      : Promise.resolve([] as PostResult[]),
    want("stories")
      ? (showNsfw ? supabase.from("stories").select("id, user_id, title, blurb, cover_url, status, profiles:user_id (username, display_name)") : supabase.from("stories").select("id, user_id, title, blurb, cover_url, status, profiles:user_id (username, display_name)").eq("is_nsfw", false))
          .or(`title.ilike.${pattern},blurb.ilike.${pattern}`)
          .order("updated_at", { ascending: false })
          .limit(limit * 2)
          .then(({ data }) =>
            ((data ?? []) as Record<string, unknown>[])
              .filter((s) => !hidden.has(s.user_id as string))
              .map((s) => {
                const profile = one(s.profiles as { username: string; display_name: string | null } | null);
                return {
                  id: s.id as string,
                  title: s.title as string,
                  blurb: (s.blurb as string | null) ?? null,
                  coverUrl: (s.cover_url as string | null) ?? null,
                  status: s.status as string,
                  author: profile ? { username: profile.username, displayName: profile.display_name } : null,
                  chapters: 0,
                };
              }),
          )
      : Promise.resolve([] as StoryResult[]),
    want("communities")
      ? (showNsfw ? supabase.from("communities").select("id, name, display_name, description, avatar_url, member_count") : supabase.from("communities").select("id, name, display_name, description, avatar_url, member_count").or("is_nsfw.is.null,is_nsfw.eq.false"))
          .or(`name.ilike.${pattern},display_name.ilike.${pattern},description.ilike.${pattern}`)
          .order("member_count", { ascending: false, nullsFirst: false })
          .limit(limit)
          .then(({ data }) =>
            ((data ?? []) as Record<string, unknown>[]).map((c) => ({
              id: c.id as string,
              name: c.name as string,
              displayName: (c.display_name as string) ?? (c.name as string),
              description: (c.description as string | null) ?? null,
              avatarUrl: (c.avatar_url as string | null) ?? null,
              memberCount: (c.member_count as number) ?? 0,
            })),
          )
      : Promise.resolve([] as CommunityResult[]),
    want("tags")
      ? supabase
          .from("tags")
          .select("id, tag, slug, usage_count, category")
          .ilike("tag", pattern)
          .order("usage_count", { ascending: false, nullsFirst: false })
          .limit(limit + 10)
          .then(({ data }) =>
            ((data ?? []) as { id: string; tag: string; slug: string; usage_count: number | null; category: string | null }[]).map((t) => ({
              id: t.id,
              tag: t.tag,
              slug: t.slug,
              usageCount: t.usage_count ?? 0,
              category: t.category,
            })),
          )
      : Promise.resolve([] as TagResult[]),
  ]);
  const keep = limit - 1;
  const safeTags = appSafeTags(tags);
  return {
    people: people.slice(0, keep),
    posts: posts.slice(0, keep),
    stories: stories.slice(0, keep),
    communities: communities.slice(0, keep),
    tags: safeTags.slice(0, keep),
    more: {
      people: people.length > keep,
      posts: posts.length > keep,
      stories: stories.length > keep,
      communities: communities.length > keep,
      tags: safeTags.length > keep,
    },
  };
}

/** Posts with a tag (by slug), newest first, as the viewer sees them. */
export async function taggedPostIds(supabase: SupabaseClient, slug: string, limit = 40): Promise<string[]> {
  const { data: tag } = await supabase.from("tags").select("id, tag, category").eq("slug", slug).maybeSingle();
  if (!tag || appSafeTags([tag as { tag: string; category: string | null }]).length === 0) return [];
  const { data } = await supabase.from("fragments_tags").select("fragment_id").eq("tag_id", (tag as { id: string }).id).limit(200);
  const ids = ((data ?? []) as { fragment_id: string }[]).map((r) => r.fragment_id);
  if (!ids.length) return [];
  const { data: posts } = await supabase
    .from("fragments")
    .select("id")
    .in("id", ids.slice(0, 200))
    .eq("is_draft", false)
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .order("published_at", { ascending: false })
    .limit(limit);
  return ((posts ?? []) as { id: string }[]).map((r) => r.id);
}

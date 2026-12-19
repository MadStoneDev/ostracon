/* eslint-disable @typescript-eslint/no-explicit-any -- untyped embeds */
import type { SupabaseClient } from "@supabase/supabase-js";
import { ANONYMOUS_USER_ID, isAnonymousAuthor } from "@ostracon/shared/anonymous";
import {
  SEARCH_ALL_LIMIT,
  SEARCH_TAB_LIMIT,
  excerptAround,
  htmlToPlainText,
  ilikePattern,
  type SearchTab,
} from "@ostracon/shared/search";
import { getSocialFilter } from "@/utils/social-filter";
import { canViewByVisibility, getVisibilityContext } from "@/utils/visibility";
import { resolveTagFilters } from "@/utils/tag-filter";
import { isBlockedTag } from "@ostracon/shared/blocked-tags";
import { shownProfileColour } from "@ostracon/shared/profile-colours";
import { supporterIds } from "@/lib/server/profiles";
import { mutedPostIds } from "@/lib/server/muted-words";

/**
 * Search (Search.dc.html), read as the user so RLS applies (visibility,
 * removed posts, NSFW opt-in). On top of that it leaves out people you've
 * muted or blocked (and who blocked you), posts with your blocked tags or
 * muted words,
 * and NSFW posts, stories, communities and adult tags unless you've opted
 * in. "All" takes the top few of each kind. People carry the public
 * supporter flag (src/lib/server/profiles.ts). Server only.
 */

export type PersonResult = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  /** Ostracon+ supporter (the public badge). */
  supporter: boolean;
};

export type PostResult = {
  id: string;
  /** Null for an anonymous post. */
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

export type CommunityResult = {
  id: string;
  name: string;
  displayName: string;
  description: string | null;
  avatarUrl: string | null;
  memberCount: number;
};

export type TagResult = { id: string; tag: string; slug: string; usageCount: number };

export type SearchResults = {
  people: PersonResult[];
  posts: PostResult[];
  stories: StoryResult[];
  communities: CommunityResult[];
  tags: TagResult[];
  /** Kinds with more than "All" shows. */
  more: Partial<Record<Exclude<SearchTab, "all">, boolean>>;
};

type Ctx = {
  supabase: SupabaseClient;
  userId: string;
  pattern: string;
  query: string;
  limit: number;
  hidden: Set<string>;
  showNsfw: boolean;
  blockedTags: string[];
  excludeExplicitTags: boolean;
};

export type SearchOptions = {
  /**
   * Leave out explicit tags whatever the opt-in: category `kink` and tags
   * matching the blocked-tag terms (packages/shared/src/blocked-tags.ts). GET
   * /api/search always sets it.
   */
  excludeExplicitTags?: boolean;
  /** Leave out NSFW posts, stories and communities whatever the opt-in (the native apps). */
  noNsfw?: boolean;
};

export async function loadSearch(
  supabase: SupabaseClient,
  userId: string,
  query: string,
  tab: SearchTab,
  options: SearchOptions = {},
): Promise<SearchResults> {
  const empty: SearchResults = { people: [], posts: [], stories: [], communities: [], tags: [], more: {} };
  if (!query) return empty;

  const [social, priv] = await Promise.all([
    getSocialFilter(supabase, userId),
    supabase.from("profile_private").select("settings, show_nsfw").eq("user_id", userId).maybeSingle(),
  ]);
  const settings = ((priv.data as any)?.settings ?? {}) as { content_tag_blocklist?: unknown };
  const ctx: Ctx = {
    supabase,
    userId,
    query,
    pattern: ilikePattern(query),
    // One extra says whether there's more.
    limit: (tab === "all" ? SEARCH_ALL_LIMIT : SEARCH_TAB_LIMIT) + 1,
    hidden: new Set(social.hiddenUserIds),
    showNsfw: !options.noNsfw && !!(priv.data as any)?.show_nsfw,
    excludeExplicitTags: !!options.excludeExplicitTags,
    blockedTags: Array.isArray(settings.content_tag_blocklist)
      ? settings.content_tag_blocklist.filter((t): t is string => typeof t === "string")
      : [],
  };

  const want = (k: Exclude<SearchTab, "all">) => tab === "all" || tab === k;
  const [people, posts, stories, communities, tags] = await Promise.all([
    want("people") ? searchPeople(ctx) : [],
    want("posts") ? searchPosts(ctx) : [],
    want("stories") ? searchStories(ctx) : [],
    want("communities") ? searchCommunities(ctx) : [],
    want("tags") ? searchTags(ctx) : [],
  ]);

  const keep = ctx.limit - 1;
  return {
    people: people.slice(0, keep),
    posts: posts.slice(0, keep),
    stories: stories.slice(0, keep),
    communities: communities.slice(0, keep),
    tags: tags.slice(0, keep),
    more: {
      people: people.length > keep,
      posts: posts.length > keep,
      stories: stories.length > keep,
      communities: communities.length > keep,
      tags: tags.length > keep,
    },
  };
}

async function searchPeople(ctx: Ctx): Promise<PersonResult[]> {
  const { data, error } = await ctx.supabase
    .from("profiles")
    .select("id, username, display_name, avatar_url, bio, profile_colour")
    .or(`username.ilike.${ctx.pattern},display_name.ilike.${ctx.pattern}`)
    .neq("id", ANONYMOUS_USER_ID)
    .order("username")
    .limit(ctx.limit + ctx.hidden.size);
  if (error) console.error("[search] people:", error);
  const people = ((data ?? []) as any[]).filter((p) => !ctx.hidden.has(p.id)).slice(0, ctx.limit);
  const supporters = await supporterIds(people.map((p) => p.id as string));
  return people.map((p) => ({
    id: p.id,
    username: p.username,
    displayName: p.display_name ?? null,
    avatarUrl: p.avatar_url ?? null,
    bio: p.bio ?? null,
    supporter: supporters.has(p.id),
    profileColour: shownProfileColour(p.profile_colour, supporters.has(p.id)),
  }));
}

async function searchPosts(ctx: Ctx): Promise<PostResult[]> {
  // Posts tagged with a matching tag count too.
  const { data: tagged } = await ctx.supabase
    .from("fragments_tags")
    .select("fragment_id, tags!inner(tag)")
    .ilike("tags.tag", ctx.pattern)
    .limit(200);
  const taggedIds = [...new Set(((tagged ?? []) as any[]).map((r) => r.fragment_id as string))];

  const select =
    "id, user_id, title, content, post_type, is_nsfw, content_warning, published_at, visibility, profiles:user_id (username, display_name)";
  const base = () =>
    ctx.supabase
      .from("fragments")
      .select(select)
      .eq("is_draft", false)
      .not("published_at", "is", null)
      .neq("post_type", "story")
      .order("published_at", { ascending: false })
      .limit(ctx.limit * 3);

  const [byText, byTag] = await Promise.all([
    base().or(`content.ilike.${ctx.pattern},title.ilike.${ctx.pattern}`),
    taggedIds.length ? base().in("id", taggedIds.slice(0, 100)) : Promise.resolve({ data: [], error: null }),
  ]);
  if (byText.error) console.error("[search] posts:", byText.error);

  const seen = new Set<string>();
  const rows = [...((byText.data ?? []) as any[]), ...((byTag.data ?? []) as any[])]
    .filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)))
    .sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime());

  const visibility = await getVisibilityContext(ctx.supabase, ctx.userId);
  const candidates = rows.filter(
    (r) =>
      (isAnonymousAuthor(r.user_id) || !ctx.hidden.has(r.user_id)) &&
      (ctx.showNsfw || !r.is_nsfw) &&
      canViewByVisibility(r.visibility, r.user_id, ctx.userId, visibility),
  );
  const candidateIds = candidates.map((r) => r.id);
  const [{ blockedIds }, muted] = await Promise.all([
    resolveTagFilters(ctx.supabase, candidateIds, ctx.blockedTags, []),
    // Muted words (migration 023).
    mutedPostIds(ctx.supabase, candidateIds),
  ]);

  return candidates
    .filter((r) => !blockedIds.has(r.id) && !muted.has(r.id))
    .slice(0, ctx.limit)
    .map((r) => {
      const profile = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
      const anonymous = isAnonymousAuthor(r.user_id);
      return {
        id: r.id,
        author:
          anonymous || !profile ? null : { username: profile.username, displayName: profile.display_name ?? null },
        title: r.title?.trim() || null,
        excerpt: excerptAround(htmlToPlainText(r.content), ctx.query, 180),
        publishedAt: r.published_at,
        postType: r.post_type ?? "vent",
        contentWarning: r.content_warning ?? null,
        isNsfw: !!r.is_nsfw,
      };
    });
}

async function searchStories(ctx: Ctx): Promise<StoryResult[]> {
  let q = ctx.supabase
    .from("stories")
    .select("id, user_id, title, blurb, cover_url, status, is_nsfw, profiles:user_id (username, display_name)")
    .or(`title.ilike.${ctx.pattern},blurb.ilike.${ctx.pattern}`)
    .order("updated_at", { ascending: false })
    .limit(ctx.limit * 2);
  if (!ctx.showNsfw) q = q.eq("is_nsfw", false);
  const { data, error } = await q;
  if (error) console.error("[search] stories:", error);

  const stories = ((data ?? []) as any[]).filter((s) => !ctx.hidden.has(s.user_id)).slice(0, ctx.limit);
  const counts = new Map<string, number>();
  if (stories.length) {
    const { data: chapters } = await ctx.supabase
      .from("fragments")
      .select("story_id")
      .in("story_id", stories.map((s) => s.id))
      .eq("is_draft", false)
      .not("published_at", "is", null);
    for (const c of (chapters ?? []) as any[]) counts.set(c.story_id, (counts.get(c.story_id) ?? 0) + 1);
  }
  return stories.map((s) => {
    const profile = Array.isArray(s.profiles) ? s.profiles[0] : s.profiles;
    return {
      id: s.id,
      title: s.title,
      blurb: s.blurb ?? null,
      coverUrl: s.cover_url ?? null,
      status: s.status,
      author: profile ? { username: profile.username, displayName: profile.display_name ?? null } : null,
      chapters: counts.get(s.id) ?? 0,
    };
  });
}

async function searchCommunities(ctx: Ctx): Promise<CommunityResult[]> {
  let q = ctx.supabase
    .from("communities")
    .select("id, name, display_name, description, avatar_url, member_count, is_nsfw")
    .or(`name.ilike.${ctx.pattern},display_name.ilike.${ctx.pattern},description.ilike.${ctx.pattern}`)
    .order("member_count", { ascending: false, nullsFirst: false })
    .limit(ctx.limit);
  if (!ctx.showNsfw) q = q.or("is_nsfw.is.null,is_nsfw.eq.false");
  const { data, error } = await q;
  if (error) console.error("[search] communities:", error);
  return ((data ?? []) as any[]).map((c) => ({
    id: c.id,
    name: c.name,
    displayName: c.display_name,
    description: c.description ?? null,
    avatarUrl: c.avatar_url ?? null,
    memberCount: c.member_count ?? 0,
  }));
}

async function searchTags(ctx: Ctx): Promise<TagResult[]> {
  const { data, error } = await ctx.supabase
    .from("tags")
    .select("id, tag, slug, usage_count, category")
    .ilike("tag", ctx.pattern)
    .order("usage_count", { ascending: false, nullsFirst: false })
    .limit(ctx.limit + ctx.blockedTags.length + 10);
  if (error) console.error("[search] tags:", error);
  const blocked = new Set(ctx.blockedTags);
  return ((data ?? []) as any[])
    .filter(
      (t) =>
        !blocked.has(t.slug) &&
        (ctx.showNsfw || t.category !== "kink") &&
        !(ctx.excludeExplicitTags && (t.category === "kink" || isBlockedTag(t.tag ?? "") || isBlockedTag(t.slug ?? ""))),
    )
    .slice(0, ctx.limit)
    .map((t) => ({ id: t.id, tag: t.tag, slug: t.slug, usageCount: t.usage_count ?? 0 }));
}

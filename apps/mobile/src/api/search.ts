import type { SupabaseClient } from "@supabase/supabase-js";
import type { SearchTab } from "@ostracon/shared/search";
import { appSafeTags } from "@/lib/tags";
import type { Api } from "./http";

/** The web's search result shapes (src/lib/server/search.ts). */
export type PersonResult = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  /** The public Ostracon+ badge (as supporter_ids()). */
  supporter?: boolean;
  /** Their profile colour, while they're a supporter. */
  profileColour?: string | null;
};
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
 * GET /api/search: the web's loadSearch as the account (RLS, blocks, mutes,
 * blocked tags, visibility). The server leaves out explicit tags and, for
 * the apps, NSFW results; explicit tags are dropped here as well.
 */
export async function search(api: Api, query: string, tab: SearchTab): Promise<SearchResults> {
  const results = await api.get<SearchResults>(`/api/search?q=${encodeURIComponent(query)}&tab=${tab}&client=app`);
  return {
    people: (results.people ?? []).map((p) => ({ ...p, supporter: p.supporter === true })),
    posts: results.posts ?? [],
    stories: results.stories ?? [],
    communities: results.communities ?? [],
    tags: appSafeTags(results.tags ?? []),
    more: results.more ?? {},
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
    .order("published_at", { ascending: false })
    .limit(limit);
  return ((posts ?? []) as { id: string }[]).map((r) => r.id);
}

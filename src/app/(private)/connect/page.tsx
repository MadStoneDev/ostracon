import Image from "next/image";
import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import { fetchUserSettings } from "@/utils/supabase/fetch-supabase";
import { CreateCommunityModal } from "@/components/communities/create-community-modal";
import CommunitySearchBar from "@/components/communities/community-search-bar";
import { IconFlame, IconSparkles, IconUsers } from "@tabler/icons-react";

export const metadata = {
  title: "Communities | Ostracon",
  description: "Discover and join communities on Ostracon",
};

type Community = {
  id: string;
  name: string;
  display_name: string;
  description: string | null;
  avatar_url: string | null;
  is_nsfw: boolean | null;
  member_count: number | null;
};

interface PageProps {
  searchParams: Promise<{ q?: string; tab?: string }>;
}

export default async function CommunitiesPage({ searchParams }: PageProps) {
  const { q = "", tab = "popular" } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const settingsRow = await fetchUserSettings();
  const settings = (settingsRow?.settings ?? null) as {
    allow_sensitive_content?: boolean;
  } | null;
  const allowSensitive = Boolean(settings?.allow_sensitive_content);

  const activeTab = (["popular", "trending", "new"].includes(tab) ? tab : "popular") as
    | "popular"
    | "trending"
    | "new";

  const query = q.trim();

  let communities: Community[] = [];

  if (query) {
    const like = `%${query}%`;
    let searchQuery = supabase
      .from("communities")
      .select("id, name, display_name, description, avatar_url, is_nsfw, member_count")
      .or(
        `name.ilike.${like},display_name.ilike.${like},description.ilike.${like}`,
      )
      .order("member_count", { ascending: false })
      .limit(50);
    if (!allowSensitive) searchQuery = searchQuery.or("is_nsfw.eq.false,is_nsfw.is.null");
    const { data } = await searchQuery;
    communities = data ?? [];
  } else if (activeTab === "trending") {
    // Trending = most post activity in last 7 days.
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data: recentPosts } = await supabase
      .from("fragments")
      .select("community_id")
      .not("community_id", "is", null)
      .eq("is_draft", false)
      .gte("published_at", sevenDaysAgo)
      .lte("published_at", new Date().toISOString());

    const counts = new Map<string, number>();
    for (const row of recentPosts ?? []) {
      if (!row.community_id) continue;
      counts.set(row.community_id, (counts.get(row.community_id) ?? 0) + 1);
    }
    const topIds = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 50)
      .map(([id]) => id);

    if (topIds.length > 0) {
      let trendingQuery = supabase
        .from("communities")
        .select("id, name, display_name, description, avatar_url, is_nsfw, member_count")
        .in("id", topIds);
      if (!allowSensitive) trendingQuery = trendingQuery.or("is_nsfw.eq.false,is_nsfw.is.null");
      const { data } = await trendingQuery;
      communities = (data ?? []).sort(
        (a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0),
      );
    }
  } else if (activeTab === "new") {
    let newQuery = supabase
      .from("communities")
      .select("id, name, display_name, description, avatar_url, is_nsfw, member_count, created_at")
      .order("created_at", { ascending: false })
      .limit(50);
    if (!allowSensitive) newQuery = newQuery.or("is_nsfw.eq.false,is_nsfw.is.null");
    const { data } = await newQuery;
    communities = data ?? [];
  } else {
    let popularQuery = supabase
      .from("communities")
      .select("id, name, display_name, description, avatar_url, is_nsfw, member_count")
      .order("member_count", { ascending: false })
      .limit(50);
    if (!allowSensitive) popularQuery = popularQuery.or("is_nsfw.eq.false,is_nsfw.is.null");
    const { data } = await popularQuery;
    communities = data ?? [];
  }

  return (
    <div className="grid gap-6 p-4">
      <div className="flex justify-between items-start gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold">Communities</h1>
          <p className="text-muted-foreground text-sm">
            Discover people who share your interests.
          </p>
        </div>
        {user && <CreateCommunityModal />}
      </div>

      <CommunitySearchBar initialQuery={query} />

      {!query && (
        <nav className="flex gap-1 border-b border-neutral-200 dark:border-neutral-800">
          <TabLink active={activeTab === "popular"} href="/connect?tab=popular" icon={<IconUsers size={14} />} label="Popular" />
          <TabLink active={activeTab === "trending"} href="/connect?tab=trending" icon={<IconFlame size={14} />} label="Trending" />
          <TabLink active={activeTab === "new"} href="/connect?tab=new" icon={<IconSparkles size={14} />} label="New" />
        </nav>
      )}

      {communities.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {communities.map((community) => (
            <Link
              key={community.id}
              href={`/connect/${community.name}`}
              className="group border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 hover:border-primary hover:shadow-sm transition-all cursor-pointer"
            >
              {community.avatar_url ? (
                <div className="relative w-full h-32 rounded-lg mb-3 overflow-hidden bg-neutral-100 dark:bg-neutral-900">
                  <Image
                    src={community.avatar_url}
                    alt={community.display_name}
                    fill
                    className="object-cover group-hover:scale-105 transition-transform duration-300"
                    unoptimized
                  />
                </div>
              ) : (
                <div className="w-full h-32 rounded-lg mb-3 bg-gradient-to-br from-primary/20 to-primary/5 grid place-content-center">
                  <IconUsers size={32} className="text-primary/60" />
                </div>
              )}
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-semibold truncate">{community.display_name}</h3>
                {community.is_nsfw && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-amber-500/10 text-amber-600 dark:text-amber-400">
                    NSFW
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">/connect/{community.name}</p>
              {community.description && (
                <p className="text-sm mt-2 line-clamp-2 opacity-80">{community.description}</p>
              )}
              <p className="text-xs text-muted-foreground mt-3">
                {community.member_count ?? 0}{" "}
                {community.member_count === 1 ? "member" : "members"}
              </p>
            </Link>
          ))}
        </div>
      ) : (
        <div className="text-center py-12 rounded-xl bg-neutral-50 dark:bg-neutral-900/50">
          <p className="text-muted-foreground">
            {query
              ? `No communities match "${query}".`
              : "No communities yet. Be the first to create one!"}
          </p>
        </div>
      )}
    </div>
  );
}

function TabLink({
  active,
  href,
  icon,
  label,
}: {
  active: boolean;
  href: string;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-1.5 px-4 py-2 text-sm font-semibold transition-all border-b-2 -mb-px ${
        active
          ? "border-primary text-primary"
          : "border-transparent text-muted-foreground hover:text-foreground"
      }`}
    >
      {icon}
      {label}
    </Link>
  );
}

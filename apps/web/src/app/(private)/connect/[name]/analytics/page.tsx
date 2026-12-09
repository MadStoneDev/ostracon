import { createClient } from "@/utils/supabase/server";
import { redirect, notFound } from "next/navigation";
import { reactionSetFor } from "@ostracon/shared/reactions";
import {
  IconUsers,
  IconArticle,
  IconHeart,
  IconMessage,
  IconTrendingUp,
} from "@tabler/icons-react";
import { personName } from "@ostracon/shared/display-name";

export const metadata = {
  title: "Community Analytics | Ostracon",
};

export default async function CommunityAnalyticsPage({
  params,
}: {
  params: Promise<{ name: string }>;
}) {
  const { name } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/auth");

  // Get community and verify admin/mod access
  const { data: community } = await supabase
    .from("communities")
    .select("id, name, display_name, member_count, created_at")
    .eq("name", name)
    .single();

  if (!community) notFound();

  const { data: membership } = await supabase
    .from("community_members")
    .select("role")
    .eq("community_id", community.id)
    .eq("user_id", user.id)
    .single();

  if (!membership || !["admin", "moderator", "owner"].includes(membership.role)) {
    redirect(`/connect/${name}`);
  }

  // Fetch analytics data
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const [postsRes, reactionsRes, commentsRes, recentMembersRes, topPostersRes] =
    await Promise.all([
      // Posts in community
      supabase
        .from("fragments")
        .select("id, published_at", { count: "exact" })
        .eq("community_id", community.id)
        .eq("is_draft", false)
        .not("published_at", "is", null),
      // Reactions on community posts
      supabase
        .from("fragment_reactions")
        .select("reaction_set, fragments!inner(community_id, post_type, is_nsfw)")
        .eq("fragments.community_id", community.id),
      // Comments on community posts
      supabase
        .from("fragment_comments")
        .select("fragment_id, fragments!inner(community_id)", { count: "exact" })
        .eq("fragments.community_id", community.id),
      // Recent members (joined in last 30 days)
      supabase
        .from("community_members")
        .select("user_id", { count: "exact" })
        .eq("community_id", community.id)
        .gte("joined_at", thirtyDaysAgo),
      // Top posters
      supabase
        .from("fragments")
        .select("user_id, profiles:user_id(username, display_name, avatar_url)")
        .eq("community_id", community.id)
        .eq("is_draft", false)
        .not("published_at", "is", null)
        .order("published_at", { ascending: false })
        .limit(100),
    ]);

  const totalPosts = postsRes.count || 0;
  // Only reactions in each post's current set count (migration 010).
  const totalReactions = (reactionsRes.data || []).filter((r) => {
    const f = (Array.isArray(r.fragments) ? r.fragments[0] : r.fragments) as
      | { post_type?: string | null; is_nsfw?: boolean | null }
      | null;
    return !!f && r.reaction_set === reactionSetFor({ postType: f.post_type, isNsfw: f.is_nsfw });
  }).length;
  const totalComments = commentsRes.count || 0;
  const newMembers30d = recentMembersRes.count || 0;

  // Calculate top posters
  const posterCounts: Record<string, { count: number; name: string }> = {};
  for (const post of topPostersRes.data || []) {
    const profile = post.profiles as any;
    if (!posterCounts[post.user_id]) {
      posterCounts[post.user_id] = {
        count: 0,
        name: profile?.username ? personName(profile.display_name, profile.username) : "unknown",
      };
    }
    posterCounts[post.user_id].count++;
  }
  const topPosters = Object.entries(posterCounts)
    .sort(([, a], [, b]) => b.count - a.count)
    .slice(0, 5);

  // Engagement rate
  const engagementRate =
    totalPosts > 0
      ? (((totalReactions + totalComments) / totalPosts) * 100).toFixed(1)
      : "0";

  const stats = [
    { label: "Members", value: community.member_count || 0, icon: IconUsers, change: `+${newMembers30d} this month` },
    { label: "Posts", value: totalPosts, icon: IconArticle },
    { label: "Reactions", value: totalReactions, icon: IconHeart },
    { label: "Comments", value: totalComments, icon: IconMessage },
    { label: "Engagement Rate", value: `${engagementRate}%`, icon: IconTrendingUp },
  ];

  return (
    <div className="flex flex-col gap-6 p-4 pb-[100px]">
      <div>
        <h1 className="font-reading text-h1 font-medium text-ink">{community.display_name} Analytics</h1>
        <p className="mt-1 text-ui-lg text-pencil">Community performance overview</p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="p-4 rounded-card border border-rule bg-sheet"
          >
            <div className="flex items-center gap-2 text-pencil mb-1">
              <stat.icon size={18} stroke={1.5} aria-hidden="true" />
              <span className="text-ui">{stat.label}</span>
            </div>
            <p className="text-h2 font-semibold text-ink tabular-nums">{stat.value}</p>
            {"change" in stat && (
              <p className="text-ui-xs text-pencil mt-0.5">{stat.change}</p>
            )}
          </div>
        ))}
      </div>

      {/* Top posters */}
      <div>
        <h2 className="text-label uppercase text-pencil mb-3">Top Contributors</h2>
        {topPosters.length === 0 ? (
          <p className="text-pencil text-ui">No posts yet</p>
        ) : (
          <div className="space-y-2">
            {topPosters.map(([userId, data], i) => (
              <div
                key={userId}
                className="flex items-center gap-3 px-3 py-2.5 rounded-field bg-sand"
              >
                <span className="text-ui font-semibold text-ink w-6 tabular-nums">
                  #{i + 1}
                </span>
                <span className="text-ui font-medium text-ink">{data.name}</span>
                <span className="ml-auto text-ui text-ink">
                  {data.count} post{data.count === 1 ? "" : "s"}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

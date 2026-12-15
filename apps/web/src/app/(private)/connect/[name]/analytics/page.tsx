import { createClient } from "@/utils/supabase/server";
import { redirect, notFound } from "next/navigation";
import { communityAnalytics } from "@/lib/server/community-moderation";
import {
  IconUsers,
  IconArticle,
  IconHeart,
  IconMessage,
  IconTrendingUp,
} from "@tabler/icons-react";

export const metadata = {
  title: "Community Analytics | Ostracon",
};

/** The same numbers as the app's Analytics screen (GET /api/communities/:name/analytics, F.28). */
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

  const result = await communityAnalytics({ userId: user.id, supabase }, name);
  if (!result.success) {
    if (result.status === 404) notFound();
    redirect(`/connect/${name}`);
  }
  const { community: c, analytics: a } = result;
  const community = { display_name: c.displayName };
  const topPosters = a.topContributors.map((t) => [t.userId, { count: t.posts, name: t.name }] as const);

  const stats = [
    { label: "Members", value: a.members, icon: IconUsers, change: `+${a.newMembers30d} this month` },
    { label: "Posts", value: a.posts, icon: IconArticle },
    { label: "Reactions", value: a.reactions, icon: IconHeart },
    { label: "Comments", value: a.comments, icon: IconMessage },
    { label: "Engagement Rate", value: a.engagementRate, icon: IconTrendingUp },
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

import Link from "next/link";
import { notFound } from "next/navigation";
import { IconBookmarks, IconArrowLeft, IconBook2 } from "@tabler/icons-react";
import { createClient } from "@/utils/supabase/server";
import { getSeriesByUser, getStoryFollowState } from "@/actions/series-actions";
import FollowThreadButton from "@/components/feed/post/follow-thread-button";
import { readingTimeMinutes, stripHtml } from "@/utils/reading";

interface PageProps {
  params: Promise<{ username: string; slug: string }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { username, slug } = await params;
  return {
    title: `${slug.replace(/-/g, " ")} · @${username} · Ostracon`,
  };
}

export default async function SeriesPage({ params }: PageProps) {
  const { username, slug } = await params;
  const supabase = await createClient();

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, username, avatar_url, bio")
    .eq("username", username)
    .single();

  if (!profile) notFound();

  const series = await getSeriesByUser(profile.id, slug);
  if (!series) notFound();
  const following = await getStoryFollowState(profile.id, slug);

  const totalMinutes = series.posts.reduce(
    (sum, p) => sum + readingTimeMinutes(p.content),
    0,
  );

  return (
    <div className="pb-[70px]">
      {/* Header */}
      <div className="mb-6">
        <Link
          href={`/profile/${username}`}
          className="inline-flex items-center gap-1 text-xs opacity-60 hover:opacity-100 mb-3 transition-opacity"
        >
          <IconArrowLeft size={14} />
          @{username}
        </Link>

        <div className="flex items-start gap-3">
          <div className="p-3 rounded-xl bg-primary/10 text-primary">
            <IconBookmarks size={28} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[10px] uppercase tracking-wider opacity-50 font-semibold">
              Thread
            </div>
            <h1 className="text-2xl md:text-3xl font-bold leading-tight">
              {series.title}
            </h1>
            {following !== null && (
              <div className="mt-2">
                <FollowThreadButton
                  authorId={profile.id}
                  slug={slug}
                  initialFollowing={following}
                />
              </div>
            )}
            <div className="mt-1 flex items-center gap-3 text-xs opacity-60">
              <span>
                {series.posts.length} {series.posts.length === 1 ? "part" : "parts"}
              </span>
              {totalMinutes > 0 && (
                <>
                  <span>·</span>
                  <span className="flex items-center gap-1">
                    <IconBook2 size={12} />
                    {totalMinutes} min total
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Post list */}
      <ol className="grid gap-2">
        {series.posts.map((post, i) => {
          const preview = stripHtml(post.content).slice(0, 180);
          const mins = readingTimeMinutes(post.content);
          return (
            <li key={post.id}>
              <Link
                href={`/post/${post.id}`}
                className="group grid grid-cols-[auto_1fr] gap-4 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:border-primary/50 hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-all"
              >
                <div className="grid place-content-center w-10 h-10 rounded-lg bg-neutral-100 dark:bg-neutral-800 group-hover:bg-primary group-hover:text-light text-sm font-bold transition-colors">
                  {post.series_position ?? i + 1}
                </div>
                <div className="min-w-0">
                  <h2 className="font-semibold leading-tight truncate">
                    {post.title || preview.slice(0, 60) || "Untitled"}
                  </h2>
                  {preview && (
                    <p className="mt-1 text-sm opacity-60 line-clamp-2">
                      {preview}
                    </p>
                  )}
                  <div className="mt-2 flex items-center gap-2 text-xs opacity-50">
                    {mins > 0 && <span>{mins} min</span>}
                    {post.published_at && (
                      <>
                        {mins > 0 && <span>·</span>}
                        <time dateTime={post.published_at}>
                          {new Date(post.published_at).toLocaleDateString(
                            undefined,
                            { month: "short", day: "numeric", year: "numeric" },
                          )}
                        </time>
                      </>
                    )}
                    {post.is_nsfw && (
                      <>
                        <span>·</span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold">
                          NSFW
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { IconBookmarks, IconArrowLeft, IconBook2 } from "@tabler/icons-react";
import { createClient } from "@/utils/supabase/server";
import { getThreadByUser } from "@/actions/series-actions";
import FollowThreadButton from "@/components/feed/post/follow-thread-button";
import AddPartButton from "@/components/feed/post/add-part-button";
import { SERIES_TEXT, seriesPartsLabel, showsAddPart } from "@ostracon/shared/series";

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

  // The same thread the app shows (GET /api/users/:id/series/:slug).
  const series = await getThreadByUser(profile.id, slug);
  if (!series) notFound();
  const following = series.following;
  const totalMinutes = series.totalMinutes;
  // "Add part N" on your own latest part (F.39): only you see it.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const latest = series.parts[series.parts.length - 1];
  const addPart =
    latest &&
    showsAddPart({ viewerId: user?.id, authorId: profile.id, postId: latest.id, orderedIds: series.parts.map((p) => p.id) })
      ? series.nextPart
      : null;

  return (
    <div className="pb-[70px]">
      {/* Header */}
      <div className="mb-6">
        <Link
          href={`/profile/${username}`}
          className="inline-flex items-center gap-1 min-h-tap text-ui-xs text-pencil hover:text-ink mb-1 transition-colors duration-160 ease-out"
        >
          <IconArrowLeft size={14} stroke={1.5} aria-hidden="true" />
          @{username}
        </Link>

        <div className="flex items-start gap-3">
          <div className="p-3 rounded-card bg-coral-tint text-ink">
            <IconBookmarks size={28} stroke={1.5} aria-hidden="true" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-label uppercase text-pencil">
              {SERIES_TEXT.kicker}
            </div>
            <h1 className="text-2xl md:text-3xl font-bold leading-tight text-ink">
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
            <div className="mt-1 flex items-center gap-3 text-ui-xs text-pencil">
              <span>
                {seriesPartsLabel(series.parts.length)}
              </span>
              {totalMinutes > 0 && (
                <>
                  <span>·</span>
                  <span className="flex items-center gap-1">
                    <IconBook2 size={12} stroke={1.5} aria-hidden="true" />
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
        {series.parts.map((post) => {
          const preview = post.preview;
          const mins = post.minutes;
          return (
            <li key={post.id}>
              <Link
                href={`/post/${post.id}`}
                className="group grid grid-cols-[auto_1fr] gap-4 p-4 rounded-card border border-rule bg-sheet text-ink hover:border-rule-strong press-card"
              >
                <div className="grid place-content-center w-10 h-10 rounded-field bg-sand text-ink group-hover:bg-coral group-hover:text-on-coral text-ui font-bold transition-colors duration-200 ease-out">
                  {post.position}
                </div>
                <div className="min-w-0">
                  <h2 className="font-semibold leading-tight truncate">
                    {post.title || preview.slice(0, 60) || "Untitled"}
                  </h2>
                  {preview && (
                    <p className="mt-1 text-ui text-pencil line-clamp-2">
                      {preview}
                    </p>
                  )}
                  <div className="mt-2 flex items-center gap-2 text-ui-xs text-pencil">
                    {mins > 0 && <span>{mins} min</span>}
                    {post.publishedAt && (
                      <>
                        {mins > 0 && <span>·</span>}
                        <time dateTime={post.publishedAt}>
                          {new Date(post.publishedAt).toLocaleDateString(
                            undefined,
                            { month: "short", day: "numeric", year: "numeric" },
                          )}
                        </time>
                      </>
                    )}
                    {post.isNsfw && (
                      <>
                        <span>·</span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-tint text-amber-ink font-semibold">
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
      {addPart !== null && (
        <div className="mt-3 flex justify-end">
          <AddPartButton slug={slug} next={addPart} />
        </div>
      )}
    </div>
  );
}

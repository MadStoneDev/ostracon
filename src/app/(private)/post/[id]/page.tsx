import React from "react";

import Link from "next/link";
import PostScreen from "@/components/feed/post-screen";
import SeriesNav from "@/components/feed/post/series-nav";
import ChapterOfStory from "@/components/story/chapter-of-story";
import { getStoryView } from "@/lib/server/stories";
import type { SupabaseClient } from "@supabase/supabase-js";
import CrisisNotice from "@/components/crisis/crisis-notice";
import { getSeriesContext } from "@/actions/series-actions";
import {
  fetchSinglePostWithInteractions,
  fetchUserSettings,
  fetchCurrentUser,
} from "@/utils/supabase/fetch-supabase";
import { isAnonymousAuthor } from "@/lib/anonymous";
import { fetchPostComments } from "@/utils/supabase/comment-actions";
import { isAgeVerifiedAdult, NSFW_MIN_AGE } from "@/utils/age";
import { getVisibilityContext, canViewByVisibility } from "@/utils/visibility";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Hidden only because it's NSFW and the viewer hasn't opted in? (The
 * database hides those; this says so instead of "not found".)
 */
async function isHiddenNsfw(postId: string): Promise<boolean> {
  if (!UUID_RE.test(postId)) return false;
  const { data } = await createAdminClient()
    .from("fragments")
    .select("is_nsfw, is_draft, deleted_at, published_at, visibility")
    .eq("id", postId)
    .maybeSingle();
  return (
    !!data?.is_nsfw &&
    !data.is_draft &&
    !data.deleted_at &&
    (!data.published_at || new Date(data.published_at) <= new Date()) &&
    (data.visibility === "public" || data.visibility === "ghost")
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const postId = (await params).id;

  // Fetch post data server-side
  const post = await fetchSinglePostWithInteractions(postId);

  return {
    title: `${post?.title || "Post"} | Ostracon`,
    description: post?.content?.slice(0, 150) || "",
  };
}

export default async function PostPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const postId = (await params).id;

  // Fetch current user first as we need the ID for interactions
  const currentUser = await fetchCurrentUser();
  const currentUserId = currentUser?.id;

  // Fetch post data with interaction metrics
  const post = await fetchSinglePostWithInteractions(postId, currentUserId);

  if (!post && (await isHiddenNsfw(postId))) {
    return <NsfwNotice />;
  }

  if (!post) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-4">
        <span className="text-lg font-bold mb-2">Post not found</span>
        <span className="text-sm italic text-center">
          The post you're looking for doesn't exist or has been removed.
        </span>
      </div>
    );
  }

  // Fetch remaining data in parallel for better performance
  const storyId = (post as { story_id?: string | null }).story_id ?? null;
  const [userSettings, comments, seriesContext, storyView] = await Promise.all([
    fetchUserSettings(),
    fetchPostComments(postId),
    storyId ? Promise.resolve(null) : getSeriesContext(postId),
    storyId
      ? createClient().then((c) =>
          getStoryView(c as unknown as SupabaseClient, currentUserId ?? null, storyId),
        )
      : Promise.resolve(null),
  ]);

  const authenticated = !!currentUser;
  const authorUsername =
    (post as { profiles?: { username?: string } | null }).profiles?.username || "";

  // Visibility gate (ghost = accessible by direct link for everyone; followers/mutuals gated)
  const visibility = (post as { visibility?: string }).visibility ?? "public";
  if (visibility === "followers" || visibility === "mutuals") {
    const supabase = await createClient();
    const ctx = await getVisibilityContext(supabase, currentUser?.id ?? null);
    if (!canViewByVisibility(visibility, post.user_id, currentUser?.id ?? null, ctx)) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[60vh] p-6 text-center">
          <div className="max-w-md grid gap-4">
            <h1 className="text-2xl font-bold">This post is limited</h1>
            <p className="text-sm opacity-70">
              The author shared this with their {visibility === "mutuals" ? "mutuals" : "followers"} only.
            </p>
          </div>
        </div>
      );
    }
  }

  // Age gate: NSFW posts need the viewer's opt-in (Settings, web only) and a
  // date of birth. The database already hides them otherwise; this is the
  // friendly version. Authors always see their own (anonymous ones too).
  let isOwn = currentUser?.id === post.user_id;
  if (!isOwn && currentUser) {
    const supabase = await createClient();
    const { data: mine } = await supabase
      .from("fragment_authors")
      .select("fragment_id")
      .eq("fragment_id", postId)
      .maybeSingle();
    isOwn = !!mine;
  }
  if (post.is_nsfw && !isOwn) {
    const s = (userSettings as { settings?: { date_of_birth?: string; show_nsfw?: boolean } } | null)?.settings ?? null;
    if (!isAgeVerifiedAdult(s?.date_of_birth) || !s?.show_nsfw) {
      return <NsfwNotice />;
    }
  }

  return (
    <>
      <CrisisNotice />
      {seriesContext && authorUsername && (
        <SeriesNav context={seriesContext} authorUsername={authorUsername} />
      )}
      {storyView && <ChapterOfStory view={storyView} chapterId={postId} />}
      <PostScreen
        postId={postId}
        post={post}
        settings={userSettings}
        authenticated={authenticated}
        comments={comments}
        currentUser={currentUser}
        viewerIsAnonymousAuthor={isOwn && isAnonymousAuthor(post.user_id)}
      />
    </>
  );
}

function NsfwNotice() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] p-6 text-center">
      <div className="max-w-md grid gap-4">
        <div className="mx-auto w-12 h-12 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 grid place-content-center text-xl font-bold">
          {NSFW_MIN_AGE}+
        </div>
        <h1 className="text-2xl font-bold">This post is marked NSFW</h1>
        <p className="text-sm opacity-70">
          NSFW posts are hidden until you choose to see them. You can turn them
          on in Settings on the Ostracon website.
        </p>
        <div className="flex justify-center gap-2 mt-2">
          <Link
            href="/settings"
            className="px-4 py-2 rounded-lg bg-primary text-light text-sm font-semibold hover:opacity-90"
          >
            Open settings
          </Link>
          <Link
            href="/explore"
            className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-sm font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            Back to explore
          </Link>
        </div>
      </div>
    </div>
  );
}

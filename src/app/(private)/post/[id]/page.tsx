import React from "react";

import Link from "next/link";
import PostScreen from "@/components/feed/post-screen";
import SeriesNav from "@/components/feed/post/series-nav";
import CrisisNotice from "@/components/crisis/crisis-notice";
import { getSeriesContext } from "@/actions/series-actions";
import {
  fetchSinglePostWithInteractions,
  fetchUserSettings,
  fetchCurrentUser,
} from "@/utils/supabase/fetch-supabase";
import { fetchPostComments } from "@/utils/supabase/comment-actions";
import { isAgeVerifiedAdult, NSFW_MIN_AGE } from "@/utils/age";
import { getVisibilityContext, canViewByVisibility } from "@/utils/visibility";
import { createClient } from "@/utils/supabase/server";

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
  const [userSettings, comments, seriesContext] = await Promise.all([
    fetchUserSettings(),
    fetchPostComments(postId),
    getSeriesContext(postId),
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

  // Age gate: NSFW posts require viewer >= 21 by DOB AND opt-in.
  // Author can always view their own posts.
  const isOwn = currentUser?.id === post.user_id;
  if (post.is_nsfw && !isOwn) {
    const s = (userSettings as { settings?: { date_of_birth?: string; allow_sensitive_content?: boolean } } | null)?.settings ?? null;
    const dob = s?.date_of_birth;
    const optedIn = s?.allow_sensitive_content;
    if (!isAgeVerifiedAdult(dob) || !optedIn) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[60vh] p-6 text-center">
          <div className="max-w-md grid gap-4">
            <div className="mx-auto w-12 h-12 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 grid place-content-center text-xl font-bold">
              {NSFW_MIN_AGE}+
            </div>
            <h1 className="text-2xl font-bold">This post is age-restricted</h1>
            <p className="text-sm opacity-70">
              The author marked this post as adult content. To view it, confirm
              your date of birth and enable sensitive content in your settings.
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
  }

  return (
    <>
      <CrisisNotice />
      {seriesContext && authorUsername && (
        <SeriesNav context={seriesContext} authorUsername={authorUsername} />
      )}
      <PostScreen
        postId={postId}
        post={post}
        settings={userSettings}
        authenticated={authenticated}
        comments={comments}
        currentUser={currentUser}
      />
    </>
  );
}

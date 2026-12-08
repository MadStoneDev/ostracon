import { notFound } from "next/navigation";
import ProfileContent from "@/components/ui/profile-content";
import { isAnonymousAuthor } from "@/lib/anonymous";
import { createClient } from "@/utils/supabase/server";
import { listUserStories } from "@/lib/server/stories";
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  fetchCurrentUser,
  fetchProfileByUsername,
  fetchPostedFeedWithInteractions,
  fetchLikedFeedWithInteractions,
  fetchSavedFeedWithInteractions,
  fetchFollowers,
  fetchFollowing,
  fetchFollowStats,
  fetchUserSettings,
  fetchUserProfilesByIds,
  fetchDraftFeedWithInteractions,
} from "@/utils/supabase/fetch-supabase";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const username = (await params).username;

  return {
    title: `${username} on Ostracon`,
    description: `The profile page for ${username}`,
  };
}

export default async function Profile({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const username = (await params).username;
  const profileData = await fetchProfileByUsername(username);
  // The Anonymous placeholder isn't a person: no profile page.
  if (!profileData || isAnonymousAuthor(profileData.id)) notFound();

  // Get current user first, as we need their ID for interaction data
  const currentUser = await fetchCurrentUser();
  const currentUserId = currentUser?.id;

  const isOwnProfile = currentUserId === profileData.id;

  // Use parallel fetching for better performance
  const [
    postedFeedWithInteractions,
    likedFeedWithInteractions,
    draftFeed,
    savedFeed,
    followStats,
    followers,
    following,
    settings,
    stories,
  ] = await Promise.all([
    fetchPostedFeedWithInteractions(profileData.id, currentUserId, 0),
    fetchLikedFeedWithInteractions(profileData.id, currentUserId, 0),
    fetchDraftFeedWithInteractions(profileData.id, currentUserId, 0),
    isOwnProfile
      ? fetchSavedFeedWithInteractions(profileData.id, currentUserId, 0)
      : Promise.resolve(null),
    fetchFollowStats(profileData.id),
    fetchFollowers(profileData.id),
    fetchFollowing(profileData.id),
    fetchUserSettings(),
    createClient().then((c) => listUserStories(c as unknown as SupabaseClient, profileData.id)),
  ]);

  // Extract user IDs, filtering out nulls
  const userIds =
    postedFeedWithInteractions
      ?.map((post) => post.user_id)
      .filter((id): id is string => id !== null && id !== undefined) || [];

  const likedUserIds =
    likedFeedWithInteractions
      ?.map((post) => post.user_id)
      .filter((id): id is string => id !== null && id !== undefined) || [];

  const savedUserIds =
    savedFeed
      ?.map((post) => post.user_id)
      .filter((id): id is string => id !== null && id !== undefined) || [];

  // Combine and deduplicate IDs
  const allUserIds = [...new Set([...userIds, ...likedUserIds, ...savedUserIds])];

  // Now allUserIds is guaranteed to be string[]
  const userProfiles = await fetchUserProfilesByIds(allUserIds);

  return (
    currentUser && (
      <ProfileContent
        currentUser={currentUser}
        profile={profileData}
        postedFeed={postedFeedWithInteractions}
        likedFeed={likedFeedWithInteractions}
        draftsFeed={draftFeed}
        savedFeed={savedFeed}
        followStats={followStats}
        followers={followers}
        following={following}
        settings={settings}
        userProfiles={userProfiles}
        stories={stories}
      />
    )
  );
}

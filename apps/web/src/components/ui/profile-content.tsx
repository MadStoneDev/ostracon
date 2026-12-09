"use client";

import React, { useState } from "react";
import type { User } from "@supabase/supabase-js";

import type { ReactionSummary } from "@ostracon/shared/reactions";
import type { Database } from "../../../database.types";
import type { ProfileCommunity, ProfileHeader as ProfileHeaderData } from "@/lib/server/profiles";
import { Tabs, tabId, tabPanelId, type TabItem } from "@/components/ui/tabs";
import ProfileHeader from "@/components/profile/profile-header";
import PostedFeed from "@/components/profile/posted-feed";
import LikedFeed from "@/components/profile/liked-feed";
import DraftsFeed from "@/components/profile/drafts-feed";
import StoriesFeed, { type ProfileStory } from "@/components/profile/stories-feed";
import CommunitiesList from "@/components/profile/communities-list";

type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type Fragment = Database["public"]["Tables"]["fragments"]["Row"] & {
  reactions?: ReactionSummary;
  commentCount?: number;
  userCommented?: boolean;
};

type Tab = "posts" | "stories" | "communities" | "reacted" | "drafts";

/**
 * A profile (Profile.dc.html): the header, then tabs for Posts, Stories and
 * Communities; on your own profile also Reacted and Drafts.
 */
export default function ProfileContent({
  currentUser,
  header,
  profile,
  postedFeed,
  likedFeed,
  draftsFeed,
  settings,
  userProfiles,
  stories = [],
  communities = [],
}: {
  currentUser: User;
  header: ProfileHeaderData;
  /** The profile row, for the feeds. */
  profile: Profile;
  postedFeed: Fragment[] | null;
  likedFeed: Fragment[] | null;
  draftsFeed: Fragment[] | null;
  settings: unknown;
  userProfiles: Record<string, Profile>;
  stories?: ProfileStory[];
  communities?: ProfileCommunity[];
}) {
  const [tab, setTab] = useState<Tab>("posts");
  const own = header.isOwn;

  const items: TabItem<Tab>[] = [
    { value: "posts", label: "Posts" },
    { value: "stories", label: "Stories" },
    { value: "communities", label: "Communities" },
    ...(own
      ? ([
          { value: "reacted", label: "Reacted" },
          { value: "drafts", label: "Drafts" },
        ] as TabItem<Tab>[])
      : []),
  ];

  const panel = () => {
    switch (tab) {
      case "stories":
        return <StoriesFeed stories={stories} isOwnProfile={own} username={header.username} />;
      case "communities":
        return <CommunitiesList communities={communities} isOwnProfile={own} username={header.username} />;
      case "reacted":
        return (
          <LikedFeed
            currentUser={currentUser}
            user={profile}
            initialLikedFeed={likedFeed}
            settings={settings}
            userProfiles={userProfiles}
          />
        );
      case "drafts":
        return <DraftsFeed currentUser={currentUser} user={profile} initialDraftsFeed={draftsFeed} />;
      case "posts":
      default:
        return (
          <PostedFeed
            currentUser={currentUser}
            user={profile}
            initialPostedFeed={postedFeed}
            settings={settings}
            userProfiles={userProfiles}
          />
        );
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-column flex-col">
      <ProfileHeader profile={header} currentUser={currentUser} />
      <Tabs
        items={items}
        value={tab}
        onChange={setTab}
        ariaLabel="Profile sections"
        idBase="profile"
        className="-mx-gutter mt-4 px-gutter md:-mx-6 md:px-6 lg:mx-0 lg:px-1"
      />
      <div
        role="tabpanel"
        id={tabPanelId("profile", tab)}
        aria-labelledby={tabId("profile", tab)}
        className="pt-1"
      >
        {panel()}
      </div>
    </div>
  );
}

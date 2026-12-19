"use client";

import React, { useLayoutEffect, useRef, useState } from "react";
import { savedScroll, saveScroll } from "@/lib/view-cache";
import type { User } from "@supabase/supabase-js";

import type { ReactionSummary } from "@ostracon/shared/reactions";
import type { Database } from "../../../database.types";
import type { ProfileCommunity, ProfileHeader as ProfileHeaderData } from "@/lib/server/profiles";
import { Tabs, tabId, tabPanelId, type TabItem } from "@/components/ui/tabs";
import ProfileHeader from "@/components/profile/profile-header";
import PostedFeed from "@/components/profile/posted-feed";
import ReactedFeed from "@/components/profile/reacted-feed";
import DraftsFeed from "@/components/profile/drafts-feed";
import ScheduledList from "@/components/profile/scheduled-list";
import type { ScheduledPage } from "@ostracon/shared/scheduled";
import type { ReactedFeedPage } from "@/actions/profile-tab-actions";
import {
  PROFILE_TAB_LABELS,
  isProfileTab,
  profileTabs,
  type DraftsPage,
  type ProfileTab,
} from "@ostracon/shared/profile-tabs";
import StoriesFeed, { type ProfileStory } from "@/components/profile/stories-feed";
import CommunitiesList from "@/components/profile/communities-list";
import { blockedNotice } from "@ostracon/shared/profile-copy";
import ProfilePhotos from "@/components/profile/profile-photos";
import type { ProfilePhoto } from "@ostracon/shared/profile-photos";
import { personName } from "@ostracon/shared/display-name";

type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type Fragment = Database["public"]["Tables"]["fragments"]["Row"] & {
  reactions?: ReactionSummary;
  commentCount?: number;
  userCommented?: boolean;
};

type Tab = ProfileTab;

/**
 * A profile (Profile.dc.html): the header, the photos strip
 * (ProfilePhotos.dc.html), then tabs for Posts, Stories, Communities and
 * Reacted (unless its owner hid it); on your own profile also Drafts (only
 * you see it). Tabs switch instantly: each tab, once opened, stays mounted (just
 * hidden), so what it loaded and how far it paged are kept. `?tab=` opens
 * one (the composer's "Save draft" lands on Drafts).
 */
export default function ProfileContent({
  currentUser,
  header,
  profile,
  postedFeed,
  pinned = [],
  reacted,
  drafts,
  scheduled = null,
  settings,
  userProfiles,
  stories = [],
  communities = [],
  photos = [],
  initialTab,
}: {
  currentUser: User;
  header: ProfileHeaderData;
  /** The profile row, for the feeds. */
  profile: Profile;
  postedFeed: Fragment[] | null;
  /** Their pinned posts, in order (none without Ostracon+). */
  pinned?: Fragment[];
  /** The first page of Reacted (null when the viewer doesn't get the tab). */
  reacted: ReactedFeedPage | null;
  /** Own profile only: the first page of Drafts. */
  drafts: DraftsPage | null;
  /** Own profile only: what's waiting to go up (a section of Drafts). */
  scheduled?: ScheduledPage | null;
  settings: unknown;
  userProfiles: Record<string, Profile>;
  stories?: ProfileStory[];
  communities?: ProfileCommunity[];
  photos?: ProfilePhoto[];
  /** From `?tab=`; ignored unless it's a tab this viewer has. */
  initialTab?: string | null;
}) {
  const own = header.isOwn;
  const available = profileTabs(own, header.reactedVisible);
  const [tab, setTab] = useState<Tab>(() =>
    isProfileTab(initialTab) && available.includes(initialTab) ? initialTab : "posts",
  );
  // Tabs opened so far: they stay mounted.
  const [visited, setVisited] = useState<Set<Tab>>(() => new Set([tab]));

  // Each tab keeps its own scroll position (F.20), and the URL says which
  // tab is open, so Back and Forward come back to it.
  const scrollKey = (which: Tab) => `profile:${header.username}:${which}`;
  const switched = useRef(false);
  const choose = (next: Tab) => {
    if (next === tab) return;
    saveScroll(currentUser.id, scrollKey(tab), window.scrollY);
    switched.current = true;
    setTab(next);
    setVisited((prev) => (prev.has(next) ? prev : new Set(prev).add(next)));
    const url = new URL(window.location.href);
    if (next === "posts") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  };
  useLayoutEffect(() => {
    if (!switched.current) return;
    switched.current = false;
    // Back where this tab was left; a tab not opened before stays where you are.
    const y = savedScroll(currentUser.id, scrollKey(tab));
    if (y !== undefined) window.scrollTo({ top: y, behavior: "instant" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs on tab change only
  }, [tab]);

  const items: TabItem<Tab>[] = available.map((value) => ({ value, label: PROFILE_TAB_LABELS[value] }));
  const blurSensitive = !!(settings as { blur_sensitive_content?: boolean } | null)?.blur_sensitive_content;

  const panel = (which: Tab) => {
    switch (which) {
      case "stories":
        return <StoriesFeed stories={stories} isOwnProfile={own} username={header.username} />;
      case "communities":
        return <CommunitiesList communities={communities} isOwnProfile={own} username={header.username} />;
      case "reacted":
        return reacted ? (
          <ReactedFeed initial={reacted} blurSensitive={blurSensitive} userId={own ? null : header.id} own={own} />
        ) : null;
      case "drafts":
        return drafts ? (
          <>
            {/* Keyed by what they hold, so a post moving between the two shows
                once the page has been read again. */}
            {scheduled && (
              <ScheduledList key={scheduled.scheduled.map((s) => `${s.id}:${s.revision}`).join()} initial={scheduled} />
            )}
            <DraftsFeed key={`${drafts.drafts[0]?.id}:${drafts.drafts[0]?.updatedAt}`} initial={drafts} />
          </>
        ) : null;
      case "posts":
      default:
        return (
          <PostedFeed
            currentUser={currentUser}
            user={profile}
            initialPostedFeed={postedFeed}
            pinned={pinned}
            colour={header.profileColour}
            settings={settings}
            userProfiles={userProfiles}
          />
        );
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-column flex-col">
      <ProfileHeader profile={header} currentUser={currentUser} />
      {header.blocked ? (
        <div className="py-10 text-center">
          <p className="text-ui-lg font-medium">{blockedNotice(header.username).title}</p>
          <p className="pt-1 text-ui text-pencil">{blockedNotice(header.username).body}</p>
        </div>
      ) : (
      <>
      <ProfilePhotos
        initial={photos}
        own={own}
        ownerName={personName(header.display_name, header.username)}
      />
      <Tabs
        items={items}
        value={tab}
        onChange={choose}
        ariaLabel="Profile sections"
        idBase="profile"
        className="-mx-gutter mt-4 px-gutter md:-mx-6 md:px-6 lg:mx-0 lg:px-1"
      />
      {available
        .filter((which) => visited.has(which))
        .map((which) => (
          <div
            key={which}
            role="tabpanel"
            id={tabPanelId("profile", which)}
            aria-labelledby={tabId("profile", which)}
            hidden={which !== tab}
            className="pt-1"
          >
            {panel(which)}
          </div>
        ))}
      </>
      )}
    </div>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { ViewableImage } from "@/components/ui/image-viewer";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import {
  IconArrowLeft,
  IconBan,
  IconBookmark,
  IconChartBar,
  IconDots,
  IconFlag,
  IconMessage,
  IconPencil,
  IconSettings,
  IconVolume,
  IconVolume3,
} from "@tabler/icons-react";

import { formatCount } from "@ostracon/shared/format-count";
import { createConversation } from "@/actions/conversation-actions";
import { muteUser, unmuteUser } from "@/actions/mute-actions";
import { blockUser } from "@/actions/block-actions";
import { toast } from "@/hooks/use-toast";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { SupporterBadge, VerifiedBadge } from "@/components/ui/badges";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import ReportButton from "@/components/report-button";
import ModerationLink from "@/components/moderation-link";
import FollowButton from "@/components/profile/follow-button";
import BioText from "@/components/profile/bio-text";
import type { ProfileHeader as ProfileHeaderData } from "@/lib/server/profiles";

/**
 * A profile's header (Profile.dc.html, PlusProfile.dc.html): optional
 * cover, avatar, display name and @handle with the supporter and verified
 * badges, "Follows you", bio, follower and following counts (links to the
 * lists), Follow / Message, and the "more" menu (mute, block, report). On
 * your own profile: an Edit profile (pencil) button instead. The banner is
 * 150px with the photo overlapping it (PlusProfile.dc.html).
 */
export default function ProfileHeader({
  profile,
  currentUser,
}: {
  profile: ProfileHeaderData;
  currentUser: User;
}) {
  const router = useRouter();
  const [followers, setFollowers] = useState(profile.followersCount);
  const [muted, setMuted] = useState(profile.muted);
  const [messaging, setMessaging] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const handle = `@${profile.username}`;
  const name = profile.display_name;
  const base = `/profile/${profile.username}`;

  const message = async () => {
    setMessaging(true);
    const result = await createConversation([profile.id]);
    setMessaging(false);
    if (result.success && result.data) {
      router.push(`/messages/${result.data.id}`);
    } else {
      toast({ title: result.error ?? "Couldn't start a conversation", variant: "destructive" });
    }
  };

  const toggleMute = async () => {
    const result = muted ? await unmuteUser(profile.id) : await muteUser(profile.id);
    if (result.success) {
      setMuted(!muted);
      toast({ title: muted ? `Unmuted ${handle}` : `Muted ${handle}` });
    } else {
      toast({ title: result.error ?? "Something went wrong", variant: "destructive" });
    }
  };

  return (
    <section aria-label={`${name ?? handle}'s profile`} className="flex flex-col">
      {/* Cover (optional) and the top controls */}
      <div
        className={
          profile.cover_url
            ? "relative -mx-gutter -mt-2 h-[150px] overflow-hidden bg-sand md:-mx-6 lg:mx-0 lg:mt-0 lg:rounded-card-lg"
            : "flex justify-between"
        }
      >
        {profile.cover_url && (
          <ViewableImage src={profile.cover_url} label="Open banner" className="absolute inset-0 h-full w-full">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={profile.cover_url} alt="" className="absolute inset-0 h-full w-full object-cover" />
          </ViewableImage>
        )}
        <div className={profile.cover_url ? "absolute inset-x-3 top-3 flex justify-between" : "contents"}>
          <button
            type="button"
            onClick={() => router.back()}
            aria-label="Back"
            className="press grid size-11 place-items-center rounded-full bg-sheet/85 text-ink hover:bg-sheet lg:invisible"
          >
            <IconArrowLeft size={20} aria-hidden="true" />
          </button>
          {!profile.isOwn && (
            <Menu>
              <MenuTrigger
                aria-label="More options"
                className="press grid size-11 place-items-center rounded-full bg-sheet/85 text-ink hover:bg-sheet data-[state=open]:bg-sand"
              >
                <IconDots size={22} aria-hidden="true" />
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem icon={muted ? <IconVolume /> : <IconVolume3 />} onSelect={toggleMute}>
                  {muted ? `Unmute ${handle}` : `Mute ${handle}`}
                </MenuItem>
                <MenuItem icon={<IconBan />} onSelect={() => setConfirmBlock(true)}>
                  Block
                </MenuItem>
                <MenuSeparator />
                <MenuItem icon={<IconFlag />} danger onSelect={() => setReportOpen(true)}>
                  Report
                </MenuItem>
              </MenuContent>
            </Menu>
          )}
        </div>
      </div>

      <div className={profile.cover_url ? "relative -mt-10 flex flex-col gap-2.5 px-0.5" : "flex flex-col gap-2.5 px-0.5 pt-1.5"}>
        <div className="flex items-end justify-between gap-3">
          {profile.avatar_url ? (
            <ViewableImage src={profile.avatar_url} label="Open profile photo" className="rounded-full">
              <Avatar src={profile.avatar_url} name={profile.username} size="xl" className="ring-4 ring-paper" />
            </ViewableImage>
          ) : (
            <Avatar src={profile.avatar_url} name={profile.username} size="xl" className="ring-4 ring-paper" />
          )}
          {profile.isOwn && (
            <div className="flex gap-2">
              <Button asChild variant="secondary" size="icon-sm" aria-label="Edit profile" title="Edit profile" className="bg-sheet">
                <Link href="/profile/edit">
                  <IconPencil aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild variant="ghost" size="icon-sm" aria-label="Settings">
                <Link href="/settings">
                  <IconSettings aria-hidden="true" />
                </Link>
              </Button>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <h1 className="flex flex-wrap items-center gap-1.5 break-words font-reading text-h1 font-semibold">
            {name ?? handle}
            {profile.supporter && <SupporterBadge size={20} />}
            {profile.is_verified && <VerifiedBadge size={20} />}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            {name && <span className="text-ui text-pencil">{handle}</span>}
            {profile.followsYou && <Chip className="h-[22px] px-2 text-[11px]">Follows you</Chip>}
          </div>
        </div>

        <BioText bio={profile.bio} />

        <div className="flex gap-[18px] text-ui">
          <Link href={`${base}/followers`} className="hover:text-coral-ink">
            <strong className="font-semibold tabular-nums">{formatCount(followers)}</strong>{" "}
            <span className="text-pencil">{followers === 1 ? "follower" : "followers"}</span>
          </Link>
          <Link href={`${base}/following`} className="hover:text-coral-ink">
            <strong className="font-semibold tabular-nums">{formatCount(profile.followingCount)}</strong>{" "}
            <span className="text-pencil">following</span>
          </Link>
        </div>

        {profile.isOwn ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
            <Link
              href="/profile/analytics"
              className="inline-flex items-center gap-1.5 text-ui-sm text-pencil hover:text-coral-ink"
            >
              <IconChartBar size={16} aria-hidden="true" />
              Your analytics
            </Link>
            <Link
              href="/profile/saved"
              className="inline-flex items-center gap-1.5 text-ui-sm text-pencil hover:text-coral-ink"
            >
              <IconBookmark size={16} aria-hidden="true" />
              Saved
            </Link>
            <ModerationLink user={currentUser} />
          </div>
        ) : (
          <div className="flex gap-2 pt-1">
            <FollowButton
              userId={profile.id}
              username={profile.username}
              initialFollowing={profile.following}
              followsYou={profile.followsYou}
              onChange={(d) => setFollowers((n) => Math.max(0, n + d))}
              className="flex-1"
            />
            <Button variant="secondary" className="flex-1 bg-sheet" onClick={message} loading={messaging}>
              {!messaging && <IconMessage aria-hidden="true" />}
              Message
            </Button>
          </div>
        )}
      </div>

      {!profile.isOwn && (
        <>
          <ReportButton
            type="profile"
            targetId={profile.id}
            currentUser={currentUser}
            open={reportOpen}
            onOpenChange={setReportOpen}
            hideTrigger
          />
          <ConfirmDialog
            open={confirmBlock}
            onOpenChange={setConfirmBlock}
            title={`Block ${handle}?`}
            description="You won't see each other's posts, and they can't message you. Follows between you are removed."
            confirmLabel="Block"
            variant="destructive"
            onConfirm={async () => {
              const result = await blockUser(profile.id);
              if (result.success) {
                toast({ title: `Blocked ${handle}` });
                router.push("/explore");
              } else {
                toast({ title: result.error ?? "Couldn't block them", variant: "destructive" });
              }
            }}
          />
        </>
      )}
    </section>
  );
}

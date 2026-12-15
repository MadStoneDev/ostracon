import { createClient } from "@/utils/supabase/server";
import { canManageCommunity } from "@ostracon/shared/community-admin";
import { notFound, redirect } from "next/navigation";
import { CommunitySettingsForm } from "@/components/communities/community-settings-form";
import { CommunityRulesEditor } from "@/components/communities/community-rules-editor";
import { CommunityMemberManagement } from "@/components/communities/community-member-management";
import { DeleteCommunityButton } from "@/components/communities/community-delete-button";
import { CommunityPendingRequests } from "@/components/communities/community-pending-requests";
import { CommunityBannedUsers } from "@/components/communities/community-banned-users";

import Link from "next/link";
import { IconArrowLeft } from "@tabler/icons-react";

interface CommunitySettingsPageProps {
  params: Promise<{
    name: string;
  }>;
}

export async function generateMetadata({ params }: CommunitySettingsPageProps) {
  const { name } = await params;
  const supabase = await createClient();

  const { data: community } = await supabase
    .from("communities")
    .select("display_name")
    .eq("name", name)
    .single();

  return {
    title: `Settings - ${community?.display_name || name} | Ostracon`,
  };
}

export default async function CommunitySettingsPage({
  params,
}: CommunitySettingsPageProps) {
  const { name } = await params;
  const supabase = await createClient();

  // Check authentication
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/auth");
  }

  // Fetch community
  const { data: community, error } = await supabase
    .from("communities")
    .select("*")
    .eq("name", name)
    .single();

  if (error || !community) {
    notFound();
  }

  // Check if user is admin/moderator
  const { data: membership } = await supabase
    .from("community_members")
    .select("role")
    .eq("community_id", community.id)
    .eq("user_id", user.id)
    .single();

  const canEdit = canManageCommunity({ viewerId: user.id, role: membership?.role, ownerId: community.created_by });

  if (!canEdit) {
    redirect(`/connect/${name}`);
  }

  // Fetch all members with profiles
  const { data: members } = await supabase
    .from("community_members")
    .select(
      `
      *,
      profiles (
        id,
        username,
        display_name,
        avatar_url
      )
    `,
    )
    .eq("community_id", community.id)
    .order("joined_at", { ascending: true });

  // Fetch pending join requests (for private communities)
  const { data: joinRequestsRaw } = await supabase
    .from("community_join_requests")
    .select(
      `
      *,
      profiles (
        username,
        display_name,
        avatar_url,
        bio
      )
    `,
    )
    .eq("community_id", community.id)
    .eq("status", "pending")
    .order("created_at", { ascending: true });

  // Map to format expected by CommunityPendingRequests
  const joinRequests = (joinRequestsRaw || []).map((r) => ({
    ...r,
    requested_at: r.created_at,
  }));

  // Parse rules from JSONB
  const rules = Array.isArray(community.rules) ? community.rules : [];

  // Fetch banned users
  const { data: bansRaw } = await supabase
    .from("community_bans")
    .select(`user_id, banned_at, banned_by, reason, profiles:user_id (username, display_name, avatar_url)`)
    .eq("community_id", community.id)
    .order("banned_at", { ascending: false });
  type BanRow = {
    user_id: string;
    banned_at: string;
    banned_by: string;
    reason: string | null;
    profiles: { username: string; display_name?: string | null; avatar_url: string | null } | null;
  };
  const bannedUsers = ((bansRaw || []) as unknown as BanRow[]).map((b) => ({
    user_id: b.user_id,
    banned_at: b.banned_at,
    banned_by: b.banned_by,
    reason: b.reason,
    profiles: b.profiles ?? { username: "", avatar_url: null },
  }));

  // Get role counts
  const adminCount = members?.filter((m) => m.role === "admin").length || 0;
  const modCount = members?.filter((m) => m.role === "moderator").length || 0;
  const memberCount = members?.filter((m) => m.role === "member").length || 0;

  return (
    <div className="flex flex-col gap-6 p-4 max-w-4xl mx-auto">
      {/* Back Button */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <Link
          href={`/connect/${name}`}
          className="press -ml-2 inline-flex min-h-tap w-fit items-center gap-2 rounded-pill px-2 text-ui text-pencil hover:bg-sand hover:text-ink"
        >
          <IconArrowLeft className="h-4 w-4" stroke={1.5} aria-hidden="true" />
          Back to {community.display_name}
        </Link>
        <Link
          href={`/connect/${name}/moderation`}
          className="press inline-flex min-h-tap items-center gap-1.5 px-4 text-ui font-medium rounded-pill border border-rule-strong text-ink hover:bg-sand"
        >
          Reports queue
        </Link>
      </div>

      {/* Header */}
      <div>
        <h1 className="font-reading text-h1 font-medium text-ink">Community Settings</h1>
        <p className="mt-1 text-ui-lg text-pencil">{community.display_name}</p>
        <div className="flex items-center gap-2 mt-2">
          <span className="text-ui-sm font-medium px-2.5 py-1 bg-coral-tint text-ink rounded-pill">
            {membership?.role}
          </span>
          {user.id === community.created_by && (
            <span className="text-ui-sm font-medium px-2.5 py-1 bg-amber-tint text-amber-ink rounded-pill">
              Creator
            </span>
          )}
        </div>
      </div>

      {/* Statistics */}
      <div className="border border-rule bg-sheet rounded-card p-4">
        <h2 className="text-ui-lg font-semibold text-ink mb-4">Community Statistics</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="p-3 bg-sand rounded-field">
            <p className="text-h2 font-semibold text-ink tabular-nums">{members?.length || 0}</p>
            <p className="text-ui-sm text-pencil">Total Members</p>
          </div>
          <div className="p-3 bg-sand rounded-field">
            <p className="text-h2 font-semibold text-ink tabular-nums">{adminCount}</p>
            <p className="text-ui-sm text-pencil">Admins</p>
          </div>
          <div className="p-3 bg-sand rounded-field">
            <p className="text-h2 font-semibold text-ink tabular-nums">{modCount}</p>
            <p className="text-ui-sm text-pencil">Moderators</p>
          </div>
          <div className="p-3 bg-sand rounded-field">
            <p className="text-h2 font-semibold text-ink tabular-nums">{memberCount}</p>
            <p className="text-ui-sm text-pencil">Members</p>
          </div>
        </div>
      </div>

      {/* Pending Join Requests (private communities) */}
      {community.join_type === "approval_required" && (joinRequests?.length ?? 0) > 0 && (
        <CommunityPendingRequests
          communityName={name}
          requests={joinRequests || []}
        />
      )}

      {/* Basic Settings */}
      <CommunitySettingsForm community={community} />

      {/* Community Rules */}
      <div className="border border-rule bg-sheet rounded-card p-4">
        <h2 className="text-ui-lg font-semibold text-ink mb-4">Community Rules</h2>
        <p className="text-ui text-pencil -mt-2 mb-4">
          Set clear rules for your community members to follow.
        </p>
        <CommunityRulesEditor communityName={name} initialRules={rules} />
      </div>

      {/* Member Management */}
      <div className="border border-rule bg-sheet rounded-card p-4">
        <h2 className="text-ui-lg font-semibold text-ink mb-4">Member Management</h2>
        <p className="text-ui text-pencil -mt-2 mb-4">
          Manage community members, assign roles, and remove members.
        </p>
        <CommunityMemberManagement
          communityName={name}
          members={members || []}
          currentUserRole={membership?.role || "member"}
          currentUserId={user.id}
          createdBy={community.created_by}
        />
      </div>

      {/* Banned users */}
      <div className="border border-rule bg-sheet rounded-card p-4">
        <h2 className="text-ui-lg font-semibold text-ink mb-4">Banned users</h2>
        <p className="text-ui text-pencil -mt-2 mb-4">
          Users here can&apos;t rejoin or post. Unban to restore access.
        </p>
        <CommunityBannedUsers communityName={name} bannedUsers={bannedUsers} />
      </div>

      {/* Danger Zone */}
      <div className="border border-destructive/40 bg-sheet rounded-card p-4">
        <h2 className="text-ui-lg font-semibold mb-4 text-destructive">Danger Zone</h2>
        <p className="text-ui text-pencil -mt-2 mb-4">
          Permanently delete this community. This action cannot be undone. All
          posts, members, and data will be lost.
        </p>
        {user.id === community.created_by ? (
          <DeleteCommunityButton
            communityName={name}
            communityDisplayName={community.display_name}
          />
        ) : (
          <p className="text-ui text-pencil">
            Only the community creator can delete the community.
          </p>
        )}
      </div>
    </div>
  );
}

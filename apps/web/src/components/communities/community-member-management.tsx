"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import type { Tables } from "../../../database.types";
import { IconShield, IconShieldExclamation, IconCrown, IconUserX, IconSearch, IconBan } from "@tabler/icons-react";
import { toast } from "@/hooks/use-toast";
import { Input } from "@/components/ui/input";
import { personName } from "@ostracon/shared/display-name";

type Profile = Tables<"profiles">;
type CommunityMember = Tables<"community_members"> & {
  profiles: Profile;
};

interface CommunityMemberManagementProps {
  communityName: string;
  members: CommunityMember[];
  currentUserRole: string;
  currentUserId: string;
  createdBy: string | null;
}

export function CommunityMemberManagement({
  communityName,
  members: initialMembers,
  currentUserRole,
  currentUserId,
  createdBy,
}: CommunityMemberManagementProps) {
  const router = useRouter();
  const [members, setMembers] = useState(initialMembers);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const filteredMembers = members.filter((member) =>
    member.profiles.username.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const updateMemberRole = async (
    userId: string,
    newRole: "member" | "moderator" | "admin",
  ) => {
    if (
      !confirm(
        `Are you sure you want to change this user's role to ${newRole}?`,
      )
    ) {
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch(
        `/api/communities/${communityName}/members/${userId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: newRole }),
        },
      );

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to update role");
      }

      // Update local state
      setMembers(
        members.map((m) =>
          m.user_id === userId ? { ...m, role: newRole } : m,
        ),
      );

      router.refresh();
    } catch (error) {
      toast({ title: error instanceof Error ? error.message : "Failed to update role", variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  const banMember = async (userId: string, username: string) => {
    const reason = prompt(
      `Ban ${username} from this community?\n\nOptionally enter a reason (shown to other mods):`,
    );
    if (reason === null) return;

    setIsLoading(true);
    try {
      const response = await fetch(
        `/api/communities/${communityName}/bans/${userId}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: reason || null }),
        },
      );
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to ban user");
      }
      setMembers(members.filter((m) => m.user_id !== userId));
      router.refresh();
    } catch (error) {
      toast({
        title: error instanceof Error ? error.message : "Failed to ban user",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const removeMember = async (userId: string, username: string) => {
    if (
      !confirm(
        `Are you sure you want to remove ${username} from this community?`,
      )
    ) {
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch(
        `/api/communities/${communityName}/members/${userId}`,
        {
          method: "DELETE",
        },
      );

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to remove member");
      }

      // Update local state
      setMembers(members.filter((m) => m.user_id !== userId));

      router.refresh();
    } catch (error) {
      toast({ title: error instanceof Error ? error.message : "Failed to remove member", variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  const transferOwnership = async (userId: string, username: string) => {
    const confirmed = prompt(
      `⚠️ WARNING: You are about to transfer ownership of this community to ${username}.\n\n` +
        `This will:\n` +
        `• Make ${username} the community creator\n` +
        `• Demote you to admin role\n` +
        `• This action CANNOT be undone\n\n` +
        `Type "TRANSFER" to confirm:`,
    );

    if (confirmed !== "TRANSFER") {
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch(
        `/api/communities/${communityName}/transfer-ownership`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ newOwnerId: userId }),
        },
      );

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to transfer ownership");
      }

      toast({ title: "Ownership transferred successfully" });
      router.refresh();
    } catch (error) {
      toast({ title: error instanceof Error ? error.message : "Failed to transfer ownership", variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  const getRoleBadge = (role: string, userId: string) => {
    const isCreator = userId === createdBy;

    if (isCreator) {
      return (
        <span className="flex items-center gap-1 px-2.5 py-1 text-ui-xs font-medium rounded-pill bg-amber-tint text-amber-ink">
          <IconCrown className="h-3.5 w-3.5" stroke={1.5} aria-hidden="true" />
          Creator
        </span>
      );
    }

    switch (role) {
      case "admin":
        return (
          <span className="flex items-center gap-1 px-2.5 py-1 text-ui-xs font-medium rounded-pill bg-destructive/10 text-destructive">
            <IconShieldExclamation className="h-3.5 w-3.5" stroke={1.5} aria-hidden="true" />
            Admin
          </span>
        );
      case "moderator":
        return (
          <span className="flex items-center gap-1 px-2.5 py-1 text-ui-xs font-medium rounded-pill bg-coral-tint text-ink">
            <IconShield className="h-3.5 w-3.5" stroke={1.5} aria-hidden="true" />
            Moderator
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-1 text-ui-xs font-medium bg-sand text-ink rounded-pill">
            Member
          </span>
        );
    }
  };

  const canModifyMember = (memberRole: string, memberId: string) => {
    // Creator can modify anyone
    if (currentUserId === createdBy) return true;

    // Can't modify yourself
    if (memberId === currentUserId) return false;

    // Can't modify creator
    if (memberId === createdBy) return false;

    // Admins can modify moderators and members
    if (currentUserRole === "admin") {
      return memberRole !== "admin";
    }

    return false;
  };

  return (
    <div className="space-y-4">
      {/* Search Bar */}
      <div className="relative">
        <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-pencil" stroke={1.5} aria-hidden="true" />
        <Input
          type="text"
          placeholder="Search members..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-10 pr-4"
        />
      </div>

      {/* Member Count */}
      <p className="text-ui text-pencil">
        {filteredMembers.length} of {members.length} members
      </p>

      {/* Members List */}
      <div className="space-y-2 max-h-96 overflow-y-auto">
        {filteredMembers.map((member) => (
          <div
            key={member.user_id}
            className="flex items-center justify-between gap-3 p-3 border border-rule bg-sheet rounded-card"
          >
            <div className="flex items-center gap-3">
              {member.profiles.avatar_url ? (
                <Image
                  src={member.profiles.avatar_url}
                  alt={member.profiles.username}
                  width={40}
                  height={40}
                  className="w-10 h-10 rounded-full object-cover"
                  unoptimized
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-sand flex items-center justify-center">
                  <span className="text-ui font-medium text-ink">
                    {member.profiles.username[0].toUpperCase()}
                  </span>
                </div>
              )}

              <div>
                <p className="text-ui font-medium text-ink">{personName(member.profiles.display_name, member.profiles.username)}</p>
                <p className="text-ui-xs text-pencil">
                  Joined {new Date(member.joined_at!).toLocaleDateString()}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {getRoleBadge(member.role || "member", member.user_id)}

              {canModifyMember(member.role || "member", member.user_id) && (
                <div className="flex gap-1">
                  {/* Role Change Dropdown */}
                  <select
                    value={member.role || "member"}
                    onChange={(e) =>
                      updateMemberRole(
                        member.user_id,
                        e.target.value as "member" | "moderator" | "admin",
                      )
                    }
                    disabled={isLoading}
                    className="h-11 px-2.5 text-ui-sm rounded-field border border-rule-strong bg-sheet text-ink transition-colors duration-160 ease-out focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50 disabled:opacity-50"
                  >
                    <option value="member">Member</option>
                    <option value="moderator">Moderator</option>
                    {currentUserRole === "admin" &&
                      currentUserId === createdBy && (
                        <option value="admin">Admin</option>
                      )}
                  </select>

                  {/* Ban Member Button */}
                  <button
                    onClick={() =>
                      banMember(member.user_id, personName(member.profiles.display_name, member.profiles.username))
                    }
                    disabled={isLoading}
                    className="press inline-flex items-center justify-center size-11 text-destructive hover:bg-destructive/10 rounded-pill disabled:opacity-50"
                    title="Ban from community"
                    aria-label="Ban from community"
                  >
                    <IconBan className="h-5 w-5" stroke={1.5} aria-hidden="true" />
                  </button>

                  {/* Remove Member Button */}
                  <button
                    onClick={() =>
                      removeMember(member.user_id, personName(member.profiles.display_name, member.profiles.username))
                    }
                    disabled={isLoading}
                    className="press inline-flex items-center justify-center size-11 text-destructive hover:bg-destructive/10 rounded-pill disabled:opacity-50"
                    title="Remove member"
                    aria-label="Remove member"
                  >
                    <IconUserX className="h-5 w-5" stroke={1.5} aria-hidden="true" />
                  </button>
                </div>
              )}

              {/* Transfer Ownership (Creator only) */}
              {currentUserId === createdBy &&
                member.user_id !== currentUserId &&
                (member.role === "admin" || member.role === "moderator") && (
                  <button
                    onClick={() =>
                      transferOwnership(
                        member.user_id,
                        personName(member.profiles.display_name, member.profiles.username),
                      )
                    }
                    disabled={isLoading}
                    className="press min-h-tap px-4 text-ui-sm font-medium border border-rule-strong text-amber-ink bg-amber-tint hover:bg-amber-tint/80 rounded-pill disabled:opacity-50"
                  >
                    Transfer Ownership
                  </button>
                )}
            </div>
          </div>
        ))}
      </div>

      {filteredMembers.length === 0 && (
        <p className="text-center text-ui text-pencil py-8">
          No members found
        </p>
      )}
    </div>
  );
}

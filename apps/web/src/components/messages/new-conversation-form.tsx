"use client";

import React, { useState } from "react";
import { User } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { toast } from "@/hooks/use-toast";
import { createConversation } from "@/actions/conversation-actions";
import UserAvatar from "@/components/ui/user-avatar";
import { IconSearch, IconArrowLeft, IconUserPlus } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { personName as oneName } from "@ostracon/shared/display-name";

type UserType = {
  id: string;
  username: string;
  display_name?: string | null;
  avatar_url: string | null;
};

type NewConversationFormProps = {
  currentUser: User;
  userProfiles: UserType[];
};

export default function NewConversationForm({
  currentUser,
  userProfiles,
}: NewConversationFormProps) {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedUsers, setSelectedUsers] = useState<UserType[]>([]);
  const [isGroup, setIsGroup] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const filteredUsers = userProfiles.filter(
    (profile) =>
      !selectedUsers.some((user) => user.id === profile.id) &&
      profile.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (profile.display_name ?? "").toLowerCase().includes(searchTerm.toLowerCase()),
  );

  const handleSelectUser = (user: UserType) => {
    if (isGroup) {
      setSelectedUsers((prev) => [...prev, user]);
    } else {
      setSelectedUsers([user]);
    }
  };

  const handleRemoveUser = (userId: string) => {
    setSelectedUsers((prev) => prev.filter((user) => user.id !== userId));
  };

  const handleToggleGroup = () => {
    setIsGroup((prev) => !prev);
    if (!isGroup && selectedUsers.length > 1) {
      // If switching to group chat and already have multiple users selected, keep them
    } else if (isGroup && selectedUsers.length > 0) {
      // If switching from group chat to individual, keep only the first user
      setSelectedUsers((prev) => [prev[0]]);
    }
  };

  const handleCreateConversation = async () => {
    if (selectedUsers.length === 0) return;

    setIsCreating(true);

    try {
      const participantIds = selectedUsers.map((user) => user.id);

      const result = await createConversation(
        participantIds,
        isGroup ? groupName : undefined,
        isGroup,
      );

      if (!result.success) {
        throw new Error(result.error || "Failed to create conversation");
      }

      if (result.data?.id) {
        router.push(`/messages/${result.data.id}`);
      }
    } catch (error) {
      console.error("Error creating conversation:", error);
      toast({ title: "Failed to create conversation", variant: "destructive" });
    } finally {
      setIsCreating(false);
    }
  };

  const handleBack = () => {
    router.push("/messages");
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="mb-4 flex items-center">
        <button
          onClick={handleBack}
          className="press -ml-2 mr-1 inline-flex size-11 items-center justify-center rounded-pill text-ink hover:bg-sand"
          aria-label="Back to messages"
        >
          <IconArrowLeft size={22} stroke={1.5} aria-hidden="true" />
        </button>
        <h1 className="font-reading text-h1 font-medium text-ink">New Message</h1>
      </div>

      {/* Group toggle */}
      <div className="mb-4 flex items-center">
        <label className="flex min-h-tap items-center cursor-pointer text-ui text-ink">
          <input
            type="checkbox"
            checked={isGroup}
            onChange={handleToggleGroup}
            className="mr-3 size-5 shrink-0 accent-ink cursor-pointer"
          />
          <span>Make this a group conversation</span>
        </label>
      </div>

      {/* Group name (if group) */}
      {isGroup && (
        <div className="mb-4">
          <Input
            type="text"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="Group name (optional)"
          />
        </div>
      )}

      {/* Selected users */}
      {selectedUsers.length > 0 && (
        <div className="mb-4">
          <div className="text-label uppercase text-pencil mb-2">To:</div>
          <div className="flex flex-wrap gap-2">
            {selectedUsers.map((user) => (
              <div
                key={user.id}
                className="flex items-center bg-sand text-ink text-ui rounded-pill pl-1 pr-0.5 py-0.5"
              >
                <UserAvatar
                  username={user.username}
                  avatar_url={user.avatar_url || ""}
                  avatarSize="w-6 h-6"
                  textSize="text-xs"
                />
                <span className="mx-1">{oneName(user.display_name, user.username)}</span>
                <button
                  onClick={() => handleRemoveUser(user.id)}
                  className="press tap-extend inline-flex size-9 items-center justify-center rounded-pill text-ink text-ui-lg hover:bg-rule"
                  aria-label={`Remove ${oneName(user.display_name, user.username)}`}
                >
                  &times;
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search */}
      {(isGroup || selectedUsers.length === 0) && (
        <div className="mb-4">
          <div className="relative">
            <Input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search users..."
              className="pl-10"
            />
            <IconSearch
              size={20}
              stroke={1.5}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-pencil"
            />
          </div>
        </div>
      )}

      {/* User list */}
      <div className={`flex-grow overflow-y-auto`}>
        {filteredUsers.length === 0 ? (
          <div className="text-center py-8 text-ui text-pencil">
            <p>No users found</p>
          </div>
        ) : (
          <div className="space-y-2">
            {filteredUsers.map((user) => (
              <button
                key={user.id}
                onClick={() => handleSelectUser(user)}
                className="w-full min-h-tap p-2 flex items-center text-ui-lg text-ink transition-colors duration-160 ease-out hover:bg-sand rounded-field"
              >
                <UserAvatar
                  username={user.username}
                  avatar_url={user.avatar_url || ""}
                  avatarSize="w-10 h-10"
                  textSize="text-base"
                />
                <span className="ml-3">{oneName(user.display_name, user.username)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Create button */}
      <div className="mt-4">
        <Button
          variant="accent"
          block
          onClick={handleCreateConversation}
          disabled={selectedUsers.length === 0 || isCreating}
        >
          <IconUserPlus size={20} stroke={1.5} aria-hidden="true" />
          {isGroup ? "Create Group Conversation" : "Start Conversation"}
        </Button>
      </div>
    </div>
  );
}

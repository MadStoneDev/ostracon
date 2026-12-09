"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { toast } from "@/hooks/use-toast";
import { IconUserX, IconUserCheck } from "@tabler/icons-react";
import { personName } from "@ostracon/shared/display-name";

interface BannedUser {
  user_id: string;
  banned_at: string;
  banned_by: string;
  reason: string | null;
  profiles: {
    username: string;
    display_name?: string | null;
    avatar_url: string | null;
  };
}

interface CommunityBannedUsersProps {
  communityName: string;
  bannedUsers: BannedUser[];
}

export function CommunityBannedUsers({
  communityName,
  bannedUsers: initialBannedUsers,
}: CommunityBannedUsersProps) {
  const router = useRouter();
  const [bannedUsers, setBannedUsers] = useState(initialBannedUsers);
  const [isLoading, setIsLoading] = useState(false);

  const unbanUser = async (userId: string, username: string) => {
    if (!confirm(`Are you sure you want to unban ${username}?`)) {
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch(
        `/api/communities/${communityName}/bans/${userId}`,
        {
          method: "DELETE",
        },
      );

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to unban user");
      }

      setBannedUsers(bannedUsers.filter((u) => u.user_id !== userId));
      router.refresh();
    } catch (error) {
      toast({ title: error instanceof Error ? error.message : "Failed to unban user", variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {bannedUsers.length === 0 ? (
        <p className="text-center text-ui text-pencil py-8">
          No banned users
        </p>
      ) : (
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {bannedUsers.map((ban) => (
            <div
              key={ban.user_id}
              className="flex items-center justify-between gap-3 p-3 border border-rule bg-sheet rounded-card"
            >
              <div className="flex items-center gap-3">
                {ban.profiles.avatar_url ? (
                  <Image
                    src={ban.profiles.avatar_url}
                    alt={ban.profiles.username}
                    width={40}
                    height={40}
                    className="w-10 h-10 rounded-full object-cover"
                    unoptimized
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center">
                    <IconUserX className="h-5 w-5 text-destructive" stroke={1.5} aria-hidden="true" />
                  </div>
                )}

                <div>
                  <p className="text-ui font-medium text-ink">{personName(ban.profiles.display_name, ban.profiles.username)}</p>
                  <p className="text-ui-xs text-pencil">
                    Banned {new Date(ban.banned_at).toLocaleDateString()}
                  </p>
                  {ban.reason && (
                    <p className="text-ui-sm text-pencil mt-1">
                      Reason: {ban.reason}
                    </p>
                  )}
                </div>
              </div>

              <button
                onClick={() => unbanUser(ban.user_id, personName(ban.profiles.display_name, ban.profiles.username))}
                disabled={isLoading}
                className="press flex shrink-0 items-center gap-1.5 min-h-tap px-4 text-ui font-medium border border-rule-strong text-ink hover:bg-sand rounded-pill disabled:opacity-50"
              >
                <IconUserCheck className="h-4 w-4" stroke={1.5} aria-hidden="true" />
                Unban
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

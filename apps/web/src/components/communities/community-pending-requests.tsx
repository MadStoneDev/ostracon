"use client";

import { useState } from "react";
import { bioPlainText } from "@ostracon/shared/bio";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { toast } from "@/hooks/use-toast";
import { IconCheck, IconX } from "@tabler/icons-react";
import { personName } from "@ostracon/shared/display-name";

interface PendingRequest {
  user_id: string;
  requested_at: string;
  profiles: {
    username: string;
    display_name?: string | null;
    avatar_url: string | null;
    bio: string | null;
  };
}

interface CommunityPendingRequestsProps {
  communityName: string;
  requests: PendingRequest[];
}

export function CommunityPendingRequests({
  communityName,
  requests: initialRequests,
}: CommunityPendingRequestsProps) {
  const router = useRouter();
  const [requests, setRequests] = useState(initialRequests);
  const [isLoading, setIsLoading] = useState(false);

  const handleRequest = async (
    userId: string,
    username: string,
    approve: boolean,
  ) => {
    setIsLoading(true);

    try {
      const response = await fetch(
        `/api/communities/${communityName}/requests/${userId}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ approve }),
        },
      );

      if (!response.ok) {
        const data = await response.json();
        throw new Error(
          data.error || `Failed to ${approve ? "approve" : "reject"} request`,
        );
      }

      setRequests(requests.filter((r) => r.user_id !== userId));
      router.refresh();
    } catch (error) {
      toast({
        title: error instanceof Error
          ? error.message
          : `Failed to ${approve ? "approve" : "reject"} request`,
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {requests.length === 0 ? (
        <p className="text-center text-ui text-pencil py-8">
          No pending requests
        </p>
      ) : (
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {requests.map((request) => (
            <div
              key={request.user_id}
              className="flex items-center justify-between gap-3 p-3 border border-rule bg-sheet rounded-card"
            >
              <div className="flex items-center gap-3">
                {request.profiles.avatar_url ? (
                  <Image
                    src={request.profiles.avatar_url}
                    alt={request.profiles.username}
                    width={40}
                    height={40}
                    className="w-10 h-10 rounded-full object-cover"
                    unoptimized
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-sand flex items-center justify-center">
                    <span className="text-ui font-medium text-ink">
                      {request.profiles.username[0].toUpperCase()}
                    </span>
                  </div>
                )}

                <div className="flex-1">
                  <p className="text-ui font-medium text-ink">{personName(request.profiles.display_name, request.profiles.username)}</p>
                  <p className="text-ui-xs text-pencil">
                    Requested{" "}
                    {new Date(request.requested_at).toLocaleDateString()}
                  </p>
                  {request.profiles.bio && (
                    <p className="text-ui-sm text-pencil mt-1 line-clamp-2">
                      {bioPlainText(request.profiles.bio)}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 gap-2">
                <button
                  onClick={() =>
                    handleRequest(
                      request.user_id,
                      personName(request.profiles.display_name, request.profiles.username),
                      true,
                    )
                  }
                  disabled={isLoading}
                  className="press inline-flex items-center justify-center size-11 bg-ink text-paper hover:bg-ink/90 rounded-pill disabled:opacity-50"
                  title="Approve"
                  aria-label="Approve"
                >
                  <IconCheck className="h-5 w-5" stroke={1.5} aria-hidden="true" />
                </button>
                <button
                  onClick={() =>
                    handleRequest(
                      request.user_id,
                      personName(request.profiles.display_name, request.profiles.username),
                      false,
                    )
                  }
                  disabled={isLoading}
                  className="press inline-flex items-center justify-center size-11 border border-rule-strong text-destructive hover:bg-destructive/10 rounded-pill disabled:opacity-50"
                  title="Reject"
                  aria-label="Reject"
                >
                  <IconX className="h-5 w-5" stroke={1.5} aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

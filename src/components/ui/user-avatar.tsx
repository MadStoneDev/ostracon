import React, { useEffect, useState } from "react";
import Image from "next/image";
import { IconX } from "@tabler/icons-react";
import { VerifiedBadge } from "@/components/ui/badges";
import { usePresence } from "@/providers/realtime-provider";

export default function UserAvatar({
  username,
  avatar_url,
  avatarSize = `h-10 w-10`,
  letterColour = `text-coral-ink`,
  textSize = `text-2xl`,
  action,
  userId,
  showPresence = false,
  isVerified = false,
}: {
  username: string;
  avatar_url: string;
  avatarSize?: string;
  letterColour?: string;
  textSize?: string;
  action?: () => void | null;
  userId?: string;
  showPresence?: boolean;
  isVerified?: boolean;
}) {
  const { onlineUsers } = usePresence();
  const isOnline = showPresence && userId ? onlineUsers.has(userId) : false;
  // States
  const [showFullScreen, setShowFullScreen] = useState(false);
  const [fullscreenImage, setFullScreenImage] = useState(``);

  // Effects
  useEffect(() => {
    if (showFullScreen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "auto";
    }
  }, [showFullScreen]);

  return (
    <article
      className={`cursor-pointer relative shrink-0 ${avatarSize} rounded-full bg-sheet border-[2px] border-rule-strong overflow-hidden`}
      onClick={() => action?.()}
    >
      {avatar_url ? (
        <Image
          src={avatar_url}
          alt={`Avatar photo of ${username}`}
          fill
          className={`object-cover`}
          unoptimized
          onClick={() => {
            if (!action && setFullScreenImage && setShowFullScreen) {
              setFullScreenImage(avatar_url);
              setShowFullScreen(true);
            }
          }}
        />
      ) : (
        <div
          className={`absolute left-0 top-0 right-0 bottom-0 grid place-content-center`}
        >
          <span className={`${textSize} font-reading ${letterColour}`}>
            {username.charAt(0).toUpperCase()}
          </span>
        </div>
      )}

      {/* Online indicator */}
      {isOnline && (
        <div className="absolute bottom-0 right-0 w-3 h-3 bg-green-600 border-2 border-paper rounded-full z-10" />
      )}

      {/* Verification badge */}
      {isVerified && (
        <div className="absolute -bottom-0.5 -right-0.5 z-10">
          <VerifiedBadge size={16} className="rounded-full bg-paper" />
        </div>
      )}

      {/* Full Screen Image */}
      {showFullScreen && (
        <article
          className={`fixed top-[60px] left-0 bottom-0 right-0 bg-ink overflow-hidden z-50`}
        >
          {fullscreenImage && (
            <Image
              src={fullscreenImage}
              alt={`Avatar photo of ${username}`}
              fill
              className={`object-contain`}
              unoptimized
            />
          )}

          <button
            aria-label="Close"
            className={`press absolute top-2 right-2 z-10 grid size-11 place-items-center rounded-full text-paper hover:bg-paper/15`}
            onClick={() => {
              setShowFullScreen(false);
              setFullScreenImage(``);
            }}
          >
            <IconX size={24} stroke={1.5} aria-hidden="true" />
          </button>
        </article>
      )}
    </article>
  );
}

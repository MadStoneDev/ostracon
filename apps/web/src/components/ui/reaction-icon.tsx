import React from "react";
import {
  IconBolt,
  IconBoltFilled,
  IconBook,
  IconBookFilled,
  IconEar,
  IconEye,
  IconEyeFilled,
  IconFlame,
  IconFlameFilled,
  IconHeart,
  IconHeartFilled,
  IconRepeat,
  IconShield,
  IconShieldFilled,
  IconStar,
  IconStarFilled,
  IconUsers,
  type Icon,
} from "@tabler/icons-react";
import type { ReactionIconName } from "@ostracon/shared/message-reactions";

/** Tabler icons for the reaction sets (packages/shared/src/reactions.ts). No emoji. */
const ICONS: Record<ReactionIconName, { outline: Icon; filled: Icon | null }> = {
  ear: { outline: IconEar, filled: null },
  heart: { outline: IconHeart, filled: IconHeartFilled },
  users: { outline: IconUsers, filled: null },
  shield: { outline: IconShield, filled: IconShieldFilled },
  bolt: { outline: IconBolt, filled: IconBoltFilled },
  star: { outline: IconStar, filled: IconStarFilled },
  book: { outline: IconBook, filled: IconBookFilled },
  flame: { outline: IconFlame, filled: IconFlameFilled },
  eye: { outline: IconEye, filled: IconEyeFilled },
  repeat: { outline: IconRepeat, filled: null },
};

export function ReactionIcon({
  icon,
  active = false,
  size = 20,
  className,
}: {
  icon: ReactionIconName;
  /** The viewer's reaction: filled where Tabler has a filled version. */
  active?: boolean;
  size?: number;
  className?: string;
}) {
  const { outline, filled } = ICONS[icon];
  const Component = active && filled ? filled : outline;
  return (
    <Component
      size={size}
      strokeWidth={1.5}
      className={className}
      aria-hidden="true"
    />
  );
}

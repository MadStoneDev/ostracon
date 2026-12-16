import { useState } from "react";
import { patchPostEverywhere } from "@ostracon/shared/view-cache";
import { viewCache } from "@/state/cache";
import { View } from "react-native";
import { ApiError } from "@/api/http";
import { postsApi, type FeedPost } from "@/api/posts";
import { haptics } from "@/lib/haptics";
import { formatCount } from "@ostracon/shared/format-count";
import { REACTION_FAILED_NOTE, REACTIONS_OFF_NOTE } from "@ostracon/shared/post-rules";
import {
  applyViewerReaction,
  quickReactions,
  reactionAfterTap,
  reactionByKey,
  reactionCount,
  type ReactionDef,
  type ReactionSummary,
} from "@ostracon/shared/reactions";
import type { ReactionIconName } from "@ostracon/shared/message-reactions";
import { useAccounts } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { FONTS, MOTION, RADII, TOUCH } from "@/theme/tokens";
import { IconBolt, IconBook, IconEar, IconEye, IconFlame, IconHeart, IconRepeat, IconShield, IconStar, IconUsers } from "./icons";
import { useToast } from "./toast";
import { PressScale, Txt, type TablerIcon } from "./ui";

/** Message reactions' icons (post reactions are emoji since F.32). */
export const REACTION_ICONS: Record<ReactionIconName, TablerIcon> = {
  ear: IconEar,
  heart: IconHeart,
  users: IconUsers,
  shield: IconShield,
  bolt: IconBolt,
  star: IconStar,
  book: IconBook,
  flame: IconFlame,
  eye: IconEye,
  repeat: IconRepeat,
};

/**
 * The post's reactions (packages/shared/src/reactions.ts): its most used,
 * topped up with the starters (🫂 😔 ❤️) and your own, up to four, each an
 * emoji and count only (the label is the accessible name), on one line that
 * never wraps and fits a 320pt-wide screen (F.33 brings the picker): four equal buttons
 * across the post's full width, 4pt apart, each a 44pt pill with a faint
 * rule border; a picked one fills coral (DESIGN.md Reactions). One reaction per
 * person per post: tap to pick, tap another to replace it, tap yours to
 * remove it. Optimistic, with a light haptic; the server's answer replaces
 * the guess. A long press opens who reacted (onPeople, on that tab).
 */
export function ReactionBar({
  postId,
  summary,
  open,
  onChange,
  onPeople,
}: {
  postId: string;
  summary: ReactionSummary;
  open: boolean;
  onChange?: (s: ReactionSummary) => void;
  /** Long press: the people sheet, on this reaction's tab. */
  onPeople?: (key: string) => void;
}) {
  const c = useColors();
  const { api, current } = useAccounts();
  const toast = useToast();
  const [state, setState] = useState(summary);
  const [busy, setBusy] = useState(false);
  const [prevSummary, setPrevSummary] = useState(summary);
  if (summary !== prevSummary) {
    // A fresh summary from the parent (refresh) wins.
    setPrevSummary(summary);
    setState(summary);
  }

  async function tap(key: string) {
    if (busy) return;
    const next = reactionAfterTap(state.viewerReaction, key);
    if (next !== null && !open) {
      toast(REACTIONS_OFF_NOTE);
      return;
    }
    haptics.light();
    const before = state;
    const optimistic = applyViewerReaction(state, next);
    setState(optimistic);
    setBusy(true);
    try {
      const res = next ? await postsApi.react(api, postId, next) : await postsApi.unreact(api, postId);
      setState(res.reactions);
      onChange?.(res.reactions);
      // Every cached copy of this post (feeds, profile tabs, the post screen).
      if (current) patchPostEverywhere<FeedPost>(viewCache, current.userId, postId, (p) => ({ ...p, reactions: res.reactions }));
    } catch (e) {
      setState(before);
      toast(e instanceof ApiError && e.status === 403 ? REACTIONS_OFF_NOTE : REACTION_FAILED_NOTE);
    } finally {
      setBusy(false);
    }
  }

  const shown = quickReactions(state)
    .map((key) => reactionByKey(key))
    .filter((r): r is ReactionDef => !!r);

  return (
    <View style={{ flexDirection: "row", gap: 4, flexWrap: "nowrap" }} accessibilityRole="toolbar" accessibilityLabel="Reactions">
      {shown.map((r) => {
        const on = state.viewerReaction === r.key;
        const count = reactionCount(state, r.key);
        return (
          <PressScale
            key={r.key}
            scale={MOTION.pressReaction}
            onPress={() => tap(r.key)}
            containerStyle={{ flex: 1, minWidth: 0 }}
            onLongPress={
              onPeople
                ? () => {
                    haptics.light();
                    onPeople(r.key);
                  }
                : undefined
            }
            delayLongPress={400}
            accessibilityRole="button"
            accessibilityLabel={`${r.label}, ${count}`}
            accessibilityHint={onPeople ? "Long press to see who reacted" : undefined}
            accessibilityActions={onPeople ? [{ name: "longpress", label: "See who reacted" }] : undefined}
            onAccessibilityAction={onPeople ? (e) => e.nativeEvent.actionName === "longpress" && onPeople(r.key) : undefined}
            accessibilityState={{ selected: on, disabled: !open && !on }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 4,
              height: TOUCH,
              paddingHorizontal: 6,
              borderRadius: RADII.pill,
              borderWidth: 1,
              borderColor: on ? c.coral : c.rule,
              backgroundColor: on ? c.coral : "transparent",
              opacity: !open && !on ? 0.5 : 1,
            }}
          >
            <Txt style={{ fontSize: 17, lineHeight: 21 }} maxFontSizeMultiplier={1.3} accessible={false}>
              {r.emoji}
            </Txt>
            <Txt
              variant="small"
              tone={on ? "onCoral" : "pencil"}
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
              style={{ fontFamily: FONTS.sansMedium, fontVariant: ["tabular-nums"] }}
            >
              {formatCount(count)}
            </Txt>
          </PressScale>
        );
      })}
    </View>
  );
}

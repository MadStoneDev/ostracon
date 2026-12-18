import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { patchPostEverywhere } from "@ostracon/shared/view-cache";
import { viewCache } from "@/state/cache";
import { ApiError } from "@/api/http";
import { postsApi, type FeedPost } from "@/api/posts";
import { haptics } from "@/lib/haptics";
import { formatCount } from "@ostracon/shared/format-count";
import { REACTION_FAILED_NOTE, REACTIONS_OFF_NOTE } from "@ostracon/shared/post-rules";
import {
  ADD_REACTION_LABEL,
  applyViewerReaction,
  reactionAfterTap,
  reactionBarSlots,
  reactionGroupsFor,
  reactionSlotLabel,
  sensitivePickerNote,
  type ReactionSlot,
  type ReactionSummary,
} from "@ostracon/shared/reactions";
import { isRefusedStatus, reactionRequests, saveReaction } from "@ostracon/shared/reaction-requests";
import type { ReactionIconName } from "@ostracon/shared/message-reactions";
import { useAccounts } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { FONTS, MOTION, RADII, SPACE, TOUCH } from "@/theme/tokens";
import {
  IconBolt,
  IconBook,
  IconEar,
  IconEye,
  IconFlame,
  IconHeart,
  IconMoodPlus,
  IconRepeat,
  IconShield,
  IconStar,
  IconUsers,
} from "./icons";
import { useToast } from "./toast";
import { Icon, PressScale, Sheet, Txt, type TablerIcon } from "./ui";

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

/** Emoji in a pill or cell: capped so the bar never wraps at the largest text size. */
const EMOJI = { fontSize: 17, lineHeight: 21 } as const;

/**
 * A post's reaction bar (F.33, DESIGN.md Reactions): equal pills across the
 * post's full width, 4pt apart, 44pt tall with a faint rule border, on one
 * line that never wraps (320pt wide, the largest text size).
 *
 * The post's top three reactions, emoji and count; with fewer than three
 * kinds used, the starters it hasn't got (🫂 😔 ❤️) as faint dashed pills
 * with no count. Your reaction fills coral-tint with a coral border; when
 * it isn't in the top three it gets its own pill (only you see it), just
 * before the add button (Tabler mood-plus, "Add a reaction"), which opens
 * the picker. Tap your reaction to remove it, another to switch to it.
 * Optimistic with a light haptic; rolled back if the server refuses, and
 * asked about again when nobody knows (no connection). A
 * long press anywhere on the bar opens Who reacted (onPeople).
 */
export function ReactionBar({
  postId,
  summary,
  open,
  isSensitive = false,
  authorName = null,
  onChange,
  onPeople,
}: {
  postId: string;
  summary: ReactionSummary;
  open: boolean;
  /** Sensitive posts: the picker offers Support and Relate only. */
  isSensitive?: boolean;
  /** For the picker's sensitive note; null when the author is anonymous. */
  authorName?: string | null;
  onChange?: (s: ReactionSummary) => void;
  /** Long press: Who reacted, on the All tab. */
  onPeople?: () => void;
}) {
  const c = useColors();
  const { api, current } = useAccounts();
  const toast = useToast();
  const [state, setState] = useState(summary);
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(false);
  const [prevSummary, setPrevSummary] = useState(summary);
  if (summary !== prevSummary) {
    // A fresh summary from the parent (refresh) wins.
    setPrevSummary(summary);
    setState(summary);
  }

  // ...and over a request of ours that started before it (F.36).
  useEffect(() => reactionRequests.superseded(postId), [postId, summary]);

  async function tap(key: string) {
    if (busy) return;
    const next = reactionAfterTap(state.viewerReaction, key);
    if (next !== null && !open) {
      toast(REACTIONS_OFF_NOTE);
      return;
    }
    haptics.light();
    setBusy(true);
    const error = await saveReaction({
      postId,
      before: state,
      optimistic: applyViewerReaction(state, next),
      send: async () => (next ? await postsApi.react(api, postId, next) : await postsApi.unreact(api, postId)).reactions,
      refetch: async () => (await postsApi.reactions(api, postId)).reactions,
      isRefusal: (e) => e instanceof ApiError && isRefusedStatus(e.status),
      show: (reactions, confirmed) => {
        setState(reactions);
        if (!confirmed) return;
        onChange?.(reactions);
        // Every cached copy of this post (feeds, profile tabs, the post screen).
        if (current) patchPostEverywhere<FeedPost>(viewCache, current.userId, postId, (p) => ({ ...p, reactions }));
      },
    });
    setBusy(false);
    if (error) toast(error instanceof ApiError && error.status === 403 ? REACTIONS_OFF_NOTE : REACTION_FAILED_NOTE);
  }

  const people = onPeople
    ? () => {
        haptics.light();
        onPeople();
      }
    : undefined;
  // Long press, and the screen reader's custom action, on every pill.
  const peopleProps = people
    ? {
        onLongPress: people,
        delayLongPress: 400,
        accessibilityHint: "Long press to see who reacted",
        accessibilityActions: [{ name: "longpress", label: "See who reacted" }],
        onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) => {
          if (e.nativeEvent.actionName === "longpress") people();
        },
      }
    : {};

  const slots = reactionBarSlots(state);

  return (
    <>
      <View style={{ flexDirection: "row", gap: 4, flexWrap: "nowrap" }} accessibilityRole="toolbar" accessibilityLabel="Reactions">
        {slots.map((s) => (
          <Pill key={s.key} slot={s} open={open} onPress={() => tap(s.key)} extra={peopleProps} />
        ))}
        <PressScale
          scale={MOTION.pressReaction}
          onPress={() => (open || state.viewerReaction ? setPicker(true) : toast(REACTIONS_OFF_NOTE))}
          containerStyle={{ flex: 1, minWidth: 0 }}
          accessibilityRole="button"
          accessibilityLabel={ADD_REACTION_LABEL}
          accessibilityState={{ disabled: !open }}
          {...peopleProps}
          style={{
            alignItems: "center",
            justifyContent: "center",
            height: TOUCH,
            borderRadius: RADII.pill,
            borderWidth: 1,
            borderColor: c.rule,
            opacity: open ? 1 : 0.5,
          }}
        >
          <Icon icon={IconMoodPlus} size={20} tone="pencil" />
        </PressScale>
      </View>
      <ReactionPicker
        open={picker}
        onClose={() => setPicker(false)}
        current={state.viewerReaction}
        isSensitive={isSensitive}
        authorName={authorName}
        onPick={(key) => {
          setPicker(false);
          void tap(key);
        }}
      />
    </>
  );
}

function Pill({
  slot,
  open,
  onPress,
  extra,
}: {
  slot: ReactionSlot;
  open: boolean;
  onPress: () => void;
  extra: object;
}) {
  const c = useColors();
  const off = !open && !slot.mine;
  return (
    <PressScale
      scale={MOTION.pressReaction}
      onPress={onPress}
      containerStyle={{ flex: 1, minWidth: 0 }}
      accessibilityRole="button"
      accessibilityLabel={reactionSlotLabel(slot)}
      accessibilityState={{ selected: slot.mine, disabled: off }}
      {...extra}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 3,
        height: TOUCH,
        paddingHorizontal: 4,
        borderRadius: RADII.pill,
        borderWidth: 1,
        borderStyle: slot.starter ? "dashed" : "solid",
        borderColor: slot.mine ? c.coral : slot.starter ? c.ruleStrong : c.rule,
        backgroundColor: slot.mine ? c.coralTint : "transparent",
        opacity: off ? 0.5 : 1,
      }}
    >
      <Txt style={[EMOJI, { opacity: slot.starter ? 0.55 : 1 }]} maxFontSizeMultiplier={1.2} accessible={false}>
        {slot.emoji}
      </Txt>
      {slot.starter ? null : (
        <Txt
          variant="small"
          tone={slot.mine ? "ink" : "pencil"}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
          maxFontSizeMultiplier={1.3}
          accessible={false}
          style={{ flexShrink: 1, fontFamily: FONTS.sansMedium, fontVariant: ["tabular-nums"] }}
        >
          {formatCount(slot.count)}
        </Txt>
      )}
    </PressScale>
  );
}

/**
 * The picker (F.33): "React", the six groups under small headings, 48pt
 * cells, your current reaction highlighted (tap it to remove it). A
 * sensitive post shows only Support and Relate, with a note saying why.
 */
export function ReactionPicker({
  open,
  onClose,
  current,
  isSensitive,
  authorName,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  current: string | null;
  isSensitive: boolean;
  authorName: string | null;
  onPick: (key: string) => void;
}) {
  const c = useColors();
  return (
    <Sheet open={open} onClose={onClose} title="React">
      <View style={{ paddingHorizontal: SPACE.screen, paddingBottom: 8, gap: 14 }}>
        {isSensitive ? (
          <Txt variant="small" tone="pencil">
            {sensitivePickerNote(authorName)}
          </Txt>
        ) : null}
        {reactionGroupsFor({ isSensitive }).map((g) => (
          <View key={g.id} style={{ gap: 6 }}>
            <Txt variant="label" tone="pencil" accessibilityRole="header">
              {g.name}
            </Txt>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
              {g.reactions.map((r) => {
                const on = r.key === current;
                return (
                  <Pressable
                    key={r.key}
                    onPress={() => onPick(r.key)}
                    accessibilityRole="button"
                    accessibilityLabel={on ? `${r.label}, your reaction` : r.label}
                    accessibilityHint={on ? "Removes your reaction" : undefined}
                    accessibilityState={{ selected: on }}
                    style={({ pressed }) => ({
                      width: 48,
                      height: 48,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: on ? c.coral : "transparent",
                      backgroundColor: on ? c.coralTint : pressed ? c.sand : "transparent",
                    })}
                  >
                    <Txt style={{ fontSize: 26, lineHeight: 32 }} maxFontSizeMultiplier={1.2} accessible={false}>
                      {r.emoji}
                    </Txt>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </View>
    </Sheet>
  );
}

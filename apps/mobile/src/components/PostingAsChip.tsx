import { useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { canAddAccount, otherAccounts } from "@/lib/accounts";
import { postingChipLabel, VISIBILITY_OPTIONS, type Visibility } from "@/lib/compose";
import { haptics } from "@/lib/haptics";
import { postingAsLine } from "@ostracon/shared/posting-as";
import { LINK_ONLY_NOTE } from "@ostracon/shared/post-rules";
import { useAccounts } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { RADII, SPACE } from "@/theme/tokens";
import { IconCheck, IconChevronDown, IconPlus } from "./icons";
import { AnonymousAvatar } from "./PostBits";
import { Avatar, Icon, Row, Sheet, Txt } from "./ui";

/**
 * The composer's one chip (F.38, above the text): who it's from and who can
 * see it, "MadStone · Public ▾" ("Anonymous · Public ▾"). It opens one sheet
 * with both: the account to post as (your other signed-in accounts and Add
 * another account; not while posting anonymously) and Who can see it.
 * Replaces the chip and the "@handle · Public" line beside Send (F.30).
 */
export function PostingAsChip({
  anonymous,
  visibility,
  onVisibility,
  onBeforeSwitch,
}: {
  anonymous: boolean;
  visibility: Visibility;
  onVisibility: (v: Visibility) => void;
  onBeforeSwitch?: () => void;
}) {
  const c = useColors();
  const { current, list, switchTo } = useAccounts();
  const [open, setOpen] = useState(false);
  if (!current) return null;
  const others = anonymous ? [] : otherAccounts(list);
  const canAdd = !anonymous && canAddAccount(list);
  const label = postingChipLabel({ username: current.username, displayName: current.displayName, anonymous, visibility });
  const line = postingAsLine(current.username, anonymous, false, current.displayName);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`Posting as ${label}`}
        accessibilityHint="Change the account or who can see it"
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          alignSelf: "flex-start",
          maxWidth: "100%",
          backgroundColor: pressed ? c.sand : anonymous ? c.sand : c.sheet,
          borderWidth: 1,
          borderColor: c.rule,
          borderRadius: RADII.pill,
          paddingLeft: 4,
          paddingRight: 12,
          paddingVertical: 4,
          minHeight: 44,
        })}
      >
        {anonymous ? <AnonymousAvatar size={34} /> : <Avatar uri={current.avatarUrl} name={current.username} size={34} />}
        <Txt variant="small" numberOfLines={1} style={{ fontWeight: "600", flexShrink: 1 }}>
          {label}
        </Txt>
        <Icon icon={IconChevronDown} size={16} tone="pencil" />
      </Pressable>

      <Sheet open={open} onClose={() => setOpen(false)} title="Post as">
        <Row
          label={line.name}
          detail={line.detail}
          tone="coral"
          right={
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Icon icon={IconCheck} size={18} tone="coral" />
              {anonymous ? <AnonymousAvatar size={32} /> : <Avatar uri={current.avatarUrl} name={current.username} size={32} />}
            </View>
          }
        />
        {others.map((a) => (
          <Row
            key={a.userId}
            label={`@${a.username}`}
            right={<Avatar uri={a.avatarUrl} name={a.username} size={32} />}
            onPress={() => {
              haptics.selection();
              setOpen(false);
              onBeforeSwitch?.();
              switchTo(a.userId);
            }}
          />
        ))}
        {canAdd ? (
          <Row
            label="Add another account"
            right={<Icon icon={IconPlus} size={18} tone="pencil" />}
            onPress={() => {
              setOpen(false);
              onBeforeSwitch?.();
              router.push("/add-account");
            }}
          />
        ) : null}
        <Txt variant="label" accessibilityRole="header" style={{ paddingHorizontal: SPACE.screen, paddingTop: 16, paddingBottom: 4 }}>
          Who can see it
        </Txt>
        <VisibilityRows
          anonymous={anonymous}
          value={visibility}
          onPick={(v) => {
            onVisibility(v);
            setOpen(false);
          }}
        />
      </Sheet>
    </>
  );
}

/**
 * Public, Followers, Mutuals and Link only (VISIBILITY_OPTIONS), the picked
 * one in coral. Anonymous posts can only be Public or Link only (F.30).
 * The chip's sheet and Write's Options › Who can see it.
 */
export function VisibilityRows({
  anonymous,
  value,
  onPick,
}: {
  anonymous: boolean;
  value: Visibility;
  onPick: (v: Visibility) => void;
}) {
  return (
    <>
      {VISIBILITY_OPTIONS.map((v) => {
        const off = anonymous && v.value !== "public" && v.value !== "ghost";
        return (
          <Row
            key={v.value}
            label={v.label}
            detail={off ? "Not for anonymous posts" : v.value === "ghost" ? `${v.detail}. ${LINK_ONLY_NOTE}` : v.detail}
            tone={value === v.value ? "coral" : "ink"}
            onPress={
              off
                ? undefined
                : () => {
                    haptics.selection();
                    onPick(v.value);
                  }
            }
          />
        );
      })}
    </>
  );
}

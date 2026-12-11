import { useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { canAddAccount, otherAccounts } from "@/lib/accounts";
import { haptics } from "@/lib/haptics";
import { postingAsLine } from "@ostracon/shared/posting-as";
import { useAccounts } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { RADII } from "@/theme/tokens";
import { IconChevronDown, IconPlus } from "./icons";
import { AnonymousAvatar } from "./PostBits";
import { Avatar, Icon, Row, Sheet, Txt } from "./ui";

/**
 * "Sal Marin · @saltandsignal · tap to switch account", or
 * "Anonymous · only you and staff know". Above the composer's text.
 */
export function PostingAsChip({ anonymous, onBeforeSwitch }: { anonymous: boolean; onBeforeSwitch?: () => void }) {
  const c = useColors();
  const { current, list, switchTo } = useAccounts();
  const [open, setOpen] = useState(false);
  if (!current) return null;
  const others = otherAccounts(list);
  // As on the web: tappable when there's another account, or room to add one.
  const canAdd = canAddAccount(list);
  const canSwitch = (others.length > 0 || canAdd) && !anonymous;
  // "Sal Marin" over "@saltandsignal · tap to switch account" (shared with the web).
  const line = postingAsLine(current.username, anonymous, canSwitch, current.displayName);
  const name = line.name;
  return (
    <>
      <Pressable
        onPress={canSwitch ? () => setOpen(true) : undefined}
        accessibilityRole={canSwitch ? "button" : "text"}
        accessibilityLabel={`Posting as ${name}. ${line.detail}`}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          alignSelf: "flex-start",
          backgroundColor: anonymous ? c.sand : c.sheet,
          borderWidth: 1,
          borderColor: c.rule,
          borderRadius: RADII.pill,
          paddingLeft: 4,
          paddingRight: 14,
          paddingVertical: 4,
          minHeight: 44,
        }}
      >
        {anonymous ? <AnonymousAvatar size={34} /> : <Avatar uri={current.avatarUrl} name={current.username} size={34} />}
        <View>
          <Txt variant="small" style={{ fontWeight: "600" }}>
            {name}
          </Txt>
          <Txt variant="meta" style={{ fontSize: 12 }}>
            {line.detail}
          </Txt>
        </View>
        {canSwitch ? <Icon icon={IconChevronDown} size={16} tone="pencil" /> : null}
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title="Post as">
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
      </Sheet>
    </>
  );
}

import { useState } from "react";
import { Pressable, View } from "react-native";
import { otherAccounts } from "@/lib/accounts";
import { haptics } from "@/lib/haptics";
import { postingAsLine } from "@ostracon/shared/posting-as";
import { useAccounts } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { RADII } from "@/theme/tokens";
import { Avatar, Row, Sheet, Txt } from "./ui";
import { personName } from "@ostracon/shared/display-name";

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
  const canSwitch = others.length > 0 && !anonymous;
  const line = postingAsLine(current.username, anonymous, canSwitch);
  const name = !anonymous && current.displayName?.trim() ? current.displayName.trim() : line.name;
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
        <Avatar uri={anonymous ? null : current.avatarUrl} name={anonymous ? "A" : current.username} size={34} />
        <View>
          <Txt variant="small" style={{ fontWeight: "600" }}>
            {name}
          </Txt>
          <Txt variant="meta" style={{ fontSize: 12 }}>
            {line.detail}
          </Txt>
        </View>
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title="Post as">
        {others.map((a) => (
          <Row
            key={a.userId}
            label={personName(a.displayName, a.username)}
            right={<Avatar uri={a.avatarUrl} name={a.username} size={32} />}
            onPress={() => {
              haptics.selection();
              setOpen(false);
              onBeforeSwitch?.();
              switchTo(a.userId);
            }}
          />
        ))}
      </Sheet>
    </>
  );
}

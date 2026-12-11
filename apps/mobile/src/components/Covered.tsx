import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { coverLabel, type Cover } from "@/lib/post-view";
import { haptics } from "@/lib/haptics";
import { useColors } from "@/theme/theme";
import { RADII } from "@/theme/tokens";
import { IconAlertTriangle, IconEyeOff } from "./icons";
import { FadeIn, Icon, Txt } from "./ui";

/**
 * Text behind its covers (muted tag, content warning, NSFW blur), one tap
 * each: "Content warning: grief · Tap to read".
 */
export function Covered({
  covers,
  children,
  onOpened,
}: {
  covers: Cover[];
  children: ReactNode;
  /** Every cover has been tapped through. */
  onOpened?: () => void;
}) {
  const c = useColors();
  const [opened, setOpened] = useState(0);
  if (opened >= covers.length) return opened > 0 ? <FadeIn>{children}</FadeIn> : <>{children}</>;
  const cover = covers[opened];
  const { title, action } = coverLabel(cover);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${action}`}
      onPress={() => {
        haptics.selection();
        const next = opened + 1;
        setOpened(next);
        if (next >= covers.length) onOpened?.();
      }}
      style={({ pressed }) => ({
        backgroundColor: pressed ? c.sand : c.paper,
        borderRadius: RADII.input,
        borderWidth: 1,
        borderColor: c.rule,
        padding: 14,
        flexDirection: "row",
        gap: 10,
        alignItems: "center",
      })}
    >
      <Icon icon={cover.kind === "nsfw" ? IconEyeOff : IconAlertTriangle} size={20} tone="pencil" />
      <View style={{ flex: 1 }}>
        <Txt variant="uiStrong">{title}</Txt>
        <Txt variant="small" tone="coral">
          {action}
        </Txt>
      </View>
    </Pressable>
  );
}

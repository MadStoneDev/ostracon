import { Linking, Pressable, View } from "react-native";
import { CRISIS_RESOURCES, type CrisisContext } from "@ostracon/shared/crisis-resources";
import { useColors } from "@/theme/theme";
import { RADII } from "@/theme/tokens";
import { IconHeart, IconPhone, IconWorld, IconX } from "./icons";
import { Icon, IconButton, Txt } from "./ui";

/**
 * The crisis panel: a coral-tint card in ink. Shown after a post, comment or
 * message with self-harm language (showCrisisResources), after a "worried"
 * report, and from "Need help now?".
 */
export function CrisisPanel({
  context,
  onDismiss,
  sent = true,
}: {
  context: CrisisContext;
  onDismiss?: () => void;
  sent?: boolean;
}) {
  const c = useColors();
  const intro = context === "message" && !sent ? null : CRISIS_RESOURCES.intros[context];
  return (
    <View
      accessibilityRole="alert"
      style={{ backgroundColor: c.coralTint, borderRadius: RADII.card, padding: 16, gap: 10 }}
    >
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <Icon icon={IconHeart} size={20} />
        <View style={{ flex: 1, gap: 4 }}>
          <Txt variant="uiStrong">{CRISIS_RESOURCES.heading}</Txt>
          {intro ? <Txt variant="small">{intro}</Txt> : null}
        </View>
        {onDismiss ? <IconButton icon={IconX} label="Dismiss" size={18} onPress={onDismiss} /> : null}
      </View>
      {CRISIS_RESOURCES.links.map((link) => (
        <Pressable
          key={link.href}
          accessibilityRole="link"
          accessibilityHint={link.detail}
          onPress={() => Linking.openURL(link.href)}
          style={({ pressed }) => ({
            flexDirection: "row",
            gap: 10,
            alignItems: "center",
            minHeight: 48,
            paddingHorizontal: 12,
            borderRadius: RADII.input,
            backgroundColor: pressed ? c.sheet : "transparent",
            borderWidth: 1,
            borderColor: c.rule,
          })}
        >
          <Icon icon={link.href.startsWith("tel:") ? IconPhone : IconWorld} size={18} />
          <View style={{ flex: 1, paddingVertical: 8 }}>
            <Txt variant="uiStrong">{link.label}</Txt>
            <Txt variant="small">{link.detail}</Txt>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

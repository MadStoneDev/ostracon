import { View } from "react-native";
import { useColors } from "@/theme/theme";
import { FONTS, RADII } from "@/theme/tokens";
import { IconMask } from "./icons";
import { Icon, Txt } from "./ui";

/** An anonymous author: the mask on an ink circle (as on the web). */
export function AnonymousAvatar({ size = 36 }: { size?: number }) {
  const c = useColors();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.ink, alignItems: "center", justifyContent: "center" }}
    >
      <Icon icon={IconMask} size={Math.round(size / 2)} color={c.paper} />
    </View>
  );
}

/**
 * A small label on a post: "NSFW" (solid ink), "CW · grief", "author",
 * "Yours · only you see this" (sand). Not a button.
 */
export function Tag({ label, solid, accessibilityLabel }: { label: string; solid?: boolean; accessibilityLabel?: string }) {
  const c = useColors();
  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel ?? label}
      style={{
        alignSelf: "flex-start",
        height: 22,
        paddingHorizontal: 8,
        borderRadius: RADII.pill,
        backgroundColor: solid ? c.ink : c.sand,
        justifyContent: "center",
      }}
    >
      <Txt variant="small" style={{ fontFamily: FONTS.sansSemibold, fontSize: 11, lineHeight: 14, color: solid ? c.paper : c.ink }}>
        {label}
      </Txt>
    </View>
  );
}

/** A post card's shape while the first page loads (the web shows the same). */
export function PostSkeleton() {
  const c = useColors();
  const bar = (width: `${number}%`, height: number) => (
    <View style={{ width, height, borderRadius: RADII.pill, backgroundColor: c.sand }} />
  );
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ backgroundColor: c.sheet, borderRadius: RADII.card, borderWidth: 1, borderColor: c.rule, padding: 16, gap: 14 }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.sand }} />
        <View style={{ flex: 1, gap: 8 }}>
          {bar("25%", 12)}
          {bar("16%", 10)}
        </View>
      </View>
      <View style={{ gap: 10 }}>
        {bar("92%", 14)}
        {bar("75%", 14)}
      </View>
    </View>
  );
}

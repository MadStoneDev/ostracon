import { View } from "react-native";
import { profileColour } from "@ostracon/shared/profile-colours";
import { useColors } from "@/theme/theme";
import { IconRosetteDiscountCheckFilled, IconShieldCheckFilled } from "./icons";
import { Icon } from "./ui";

/**
 * Badges after a name, as the web's (src/components/ui/badges.tsx):
 * Ostracon+ supporter, the filled rosette in the profile colour (coral);
 * verified, the filled shield-check in ink (never sold). Read out as just
 * "Supporter": nothing beside a name sells anything
 * (docs/mobile/STORE.md › Selling Ostracon+).
 */
export function NameBadges({
  supporter,
  verified,
  colour,
  size = 16,
}: {
  supporter?: boolean | null;
  verified?: boolean | null;
  /** Their profile colour (packages/shared/src/profile-colours.ts); coral without one. */
  colour?: string | null;
  size?: number;
}) {
  const c = useColors();
  if (!supporter && !verified) return null;
  const scheme = profileColour(colour);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      {supporter ? (
        <View accessible accessibilityRole="image" accessibilityLabel="Supporter">
          <Icon icon={IconRosetteDiscountCheckFilled} size={size} color={scheme.id === "ink" ? c.ink : scheme.main} />
        </View>
      ) : null}
      {verified ? (
        <View accessible accessibilityRole="image" accessibilityLabel="Verified">
          <Icon icon={IconShieldCheckFilled} size={size} tone="ink" />
        </View>
      ) : null}
    </View>
  );
}

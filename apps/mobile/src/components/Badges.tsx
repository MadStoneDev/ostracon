import { View } from "react-native";
import { profileColour } from "@ostracon/shared/profile-colours";
import { useColors } from "@/theme/theme";
import { IconRosetteDiscountCheckFilled, IconShieldCheckFilled } from "./icons";
import { Icon } from "./ui";

/**
 * Badges after a name, as the web's (src/components/ui/badges.tsx):
 * Ostracon+ supporter, the filled rosette in the profile colour (coral);
 * verified, the filled shield-check in ink (never sold). The supporter
 * label is just "Supporter": the app doesn't name or sell Ostracon+
 * (docs/STORE.md › Selling Ostracon+).
 */
export function NameBadges({ supporter, verified, size = 16 }: { supporter?: boolean | null; verified?: boolean | null; size?: number }) {
  const c = useColors();
  if (!supporter && !verified) return null;
  const scheme = profileColour(null);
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

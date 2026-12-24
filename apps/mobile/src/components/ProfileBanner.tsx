import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import type { ProfileColourScheme } from "@ostracon/shared/profile-colours";

/**
 * A supporter's banner in their profile colour, when they haven't added a
 * photo (PlusProfile.dc.html): the main colour with the light one glowing
 * at the top right, as the website's. Fills its parent; decoration only.
 */
export function ProfileBanner({ scheme }: { scheme: ProfileColourScheme }) {
  return (
    <Svg width="100%" height="100%" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <RadialGradient id={`glow-${scheme.id}`} cx="75%" cy="20%" rx="60%" ry="140%">
          <Stop offset="0" stopColor={scheme.light} />
          <Stop offset="0.7" stopColor={scheme.light} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={scheme.main} />
      <Rect width="100%" height="100%" fill={`url(#glow-${scheme.id})`} />
    </Svg>
  );
}

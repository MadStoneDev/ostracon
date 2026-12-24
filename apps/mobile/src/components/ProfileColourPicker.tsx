import { Pressable, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import { haptics } from "@/lib/haptics";
import { useColors } from "@/theme/theme";
import { PROFILE_COLOURS, PROFILE_COLOUR_IDS, type ProfileColourId } from "@ostracon/shared/profile-colours";
import { IconBan } from "./icons";
import { Icon, Txt } from "./ui";

/**
 * The profile colour (Ostracon+, PlusProfile.dc.html): 44px swatches, half
 * light and half main, the chosen one ringed in ink. "None" is the ordinary
 * profile.
 */
export function ProfileColourPicker({
  value,
  disabled,
  onChange,
}: {
  value: ProfileColourId | null;
  disabled?: boolean;
  onChange: (value: ProfileColourId | null) => void;
}) {
  const c = useColors();
  const name = (id: ProfileColourId | null) => (id ? PROFILE_COLOURS[id].name : "None");
  return (
    <View style={{ gap: 8 }}>
      <Txt variant="label">Profile colour · {name(value)}</Txt>
      <View accessibilityRole="radiogroup" accessibilityLabel="Profile colour" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {[null, ...PROFILE_COLOUR_IDS].map((id) => {
          const on = id === value;
          const scheme = id && PROFILE_COLOURS[id];
          return (
            <Pressable
              key={id ?? "none"}
              disabled={disabled}
              onPress={() => {
                if (on) return;
                haptics.selection();
                onChange(id);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled: !!disabled }}
              accessibilityLabel={name(id)}
              // The ring sits outside the 44px swatch, with a gap (as the web's ring offset).
              style={{ width: 54, height: 54, borderRadius: 27, borderWidth: 3, borderColor: on ? c.ink : "transparent", padding: 2 }}
            >
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  overflow: "hidden",
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: on ? 0 : 1,
                  borderColor: c.ruleStrong,
                }}
              >
                {scheme ? (
                  <Svg width={44} height={44} viewBox="0 0 44 44" style={{ position: "absolute" }}>
                    <Rect width={44} height={44} fill={scheme.main} />
                    <Path d="M0 0H44L0 44Z" fill={scheme.light} />
                  </Svg>
                ) : (
                  <Icon icon={IconBan} size={20} tone="pencil" />
                )}
              </View>
            </Pressable>
          );
        })}
      </View>
      <Txt variant="meta">Your banner (when you haven&apos;t added one), the ring round your photo and your badge.</Txt>
    </View>
  );
}

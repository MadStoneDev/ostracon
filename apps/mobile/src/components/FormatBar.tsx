import { ScrollView, View } from "react-native";
import { POST_FORMATS, type PostFormat } from "@ostracon/shared/rich-text";
import { IconBold, IconEyeOff, IconItalic, IconStrikethrough } from "@/components/icons";
import { Icon, PressScale, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useColors } from "@/theme/theme";
import { FONTS, MOTION, RADII, TOUCH } from "@/theme/tokens";

const ICONS = {
  bold: IconBold,
  italic: IconItalic,
  strike: IconStrikethrough,
  spoiler: IconEyeOff,
} as const;

/**
 * The formatting bar above the keyboard while you write a post, thread or
 * chapter (F.27): Bold, Italic, Strikethrough and Spoiler, the website
 * editor's toolbar (packages/shared/src/rich-text.ts). Each wraps the
 * selection in its marks, or takes them off again (src/lib/rich-text.ts).
 */
export function FormatBar({ onFormat }: { onFormat: (format: PostFormat) => void }) {
  const c = useColors();
  return (
    <View
      accessibilityRole="toolbar"
      accessibilityLabel="Formatting"
      style={{ borderTopWidth: 1, borderTopColor: c.rule, backgroundColor: c.sheet }}
    >
      <ScrollView
        horizontal
        keyboardShouldPersistTaps="always"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ alignItems: "center", gap: 4, paddingHorizontal: 8, height: 52 }}
      >
        {POST_FORMATS.map((f) => (
          <View key={f.key} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            {f.key === "spoiler" ? <View style={{ width: 1, height: 22, backgroundColor: c.rule, marginHorizontal: 4 }} /> : null}
            <PressScale
              onPress={() => {
                haptics.selection();
                onFormat(f.key);
              }}
              accessibilityRole="button"
              accessibilityLabel={f.label}
              scale={MOTION.pressReaction}
              style={{
                minWidth: TOUCH,
                height: TOUCH,
                paddingHorizontal: f.key === "spoiler" ? 12 : 0,
                borderRadius: RADII.pill,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
              }}
            >
              <Icon icon={ICONS[f.key]} size={20} />
              {f.key === "spoiler" ? (
                <Txt variant="small" style={{ fontFamily: FONTS.sansMedium }}>
                  {f.label}
                </Txt>
              ) : null}
            </PressScale>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

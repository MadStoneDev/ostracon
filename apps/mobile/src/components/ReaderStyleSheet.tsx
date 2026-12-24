import { Pressable, View } from "react-native";
import { haptics } from "@/lib/haptics";
import { READING_FONTS, readerPalette } from "@/lib/reader-style";
import { useColors, useTheme } from "@/theme/theme";
import { RADII, SPACE } from "@/theme/tokens";
import {
  READER_FONTS,
  READER_FONT_LABELS,
  READER_STYLE_COPY,
  READER_THEMES,
  READER_THEME_LABELS,
  type ReaderStyle,
} from "@ostracon/shared/reader-style";
import { IconCheck } from "./icons";
import { Icon, Sheet, Txt } from "./ui";

/** Reader style (Ostracon+): the theme and font of the chapter page. Each option is shown in itself. */
export function ReaderStyleSheet({
  open,
  onClose,
  style,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  style: ReaderStyle;
  onChange: (next: Partial<ReaderStyle>) => void;
}) {
  const { scheme } = useTheme();
  return (
    <Sheet open={open} onClose={onClose} title={READER_STYLE_COPY.title}>
      <View style={{ paddingHorizontal: SPACE.screen, paddingBottom: 8, gap: 20 }}>
        <View style={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel={READER_STYLE_COPY.theme}>
          <Txt variant="label">{READER_STYLE_COPY.theme}</Txt>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {READER_THEMES.map((theme) => {
              const look = readerPalette(theme, scheme);
              return (
                <Option
                  key={theme}
                  label={READER_THEME_LABELS[theme]}
                  on={style.theme === theme}
                  background={look.paper}
                  color={look.ink}
                  half
                  onPress={() => onChange({ theme })}
                />
              );
            })}
          </View>
        </View>
        <View style={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel={READER_STYLE_COPY.font}>
          <Txt variant="label">{READER_STYLE_COPY.font}</Txt>
          {READER_FONTS.map((font) => (
            <Option
              key={font}
              label={READER_FONT_LABELS[font]}
              on={style.font === font}
              fontFamily={READING_FONTS[font].regular}
              onPress={() => onChange({ font })}
            />
          ))}
        </View>
      </View>
    </Sheet>
  );
}

function Option({
  label,
  on,
  background,
  color,
  fontFamily,
  half,
  onPress,
}: {
  label: string;
  on: boolean;
  background?: string;
  color?: string;
  fontFamily?: string;
  /** Two to a row. */
  half?: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  const ink = color ?? c.ink;
  return (
    <Pressable
      onPress={() => {
        if (on) return;
        haptics.selection();
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      style={{
        minHeight: 56,
        flexGrow: 1,
        flexBasis: half ? "45%" : undefined,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
        paddingHorizontal: 14,
        borderRadius: RADII.input,
        borderWidth: on ? 2 : 1,
        borderColor: on ? c.ink : c.ruleStrong,
        backgroundColor: background,
      }}
    >
      <Txt style={{ fontSize: 16, color: ink, ...(fontFamily ? { fontFamily } : {}) }}>{label}</Txt>
      {on ? <Icon icon={IconCheck} size={18} color={ink} /> : null}
    </Pressable>
  );
}

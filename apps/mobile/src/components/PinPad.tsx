import { Pressable, View } from "react-native";
import { haptics } from "@/lib/haptics";
import { PIN_MAX } from "@/lib/pin";
import { useColors } from "@/theme/theme";
import { FONTS } from "@/theme/tokens";
import { IconBackspace } from "./icons";
import { Icon, Txt } from "./ui";

/**
 * Dots and a number pad for the PIN lock (System.dc.html): 16px dots, then
 * a 3-column keypad of 60px keys with 16px corners on sheet with a rule
 * border, Geist 22px digits.
 */
export function PinPad({ value, onChange, length }: { value: string; onChange: (v: string) => void; length?: number }) {
  const c = useColors();
  const max = length ?? PIN_MAX;
  const rows = [
    ["1", "2", "3"],
    ["4", "5", "6"],
    ["7", "8", "9"],
    ["", "0", "del"],
  ];
  return (
    <View style={{ alignSelf: "stretch", gap: 16 }}>
      <View
        style={{ flexDirection: "row", gap: 14, paddingVertical: 6 }}
        accessibilityLabel={`PIN entered: ${value.length} digits`}
      >
        {Array.from({ length: Math.max(4, length ?? Math.max(4, value.length)) }).map((_, i) => (
          <View
            key={i}
            style={{
              width: 16,
              height: 16,
              borderRadius: 8,
              borderWidth: i < value.length ? 0 : 1.5,
              borderColor: c.ruleStrong,
              backgroundColor: i < value.length ? c.ink : "transparent",
            }}
          />
        ))}
      </View>
      <View style={{ gap: 10 }} accessibilityLabel="Keypad">
        {rows.map((row, r) => (
          <View key={r} style={{ flexDirection: "row", gap: 10 }}>
            {row.map((k, i) =>
              k === "" ? (
                <View key={i} style={{ flex: 1, height: 60 }} />
              ) : (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  accessibilityLabel={k === "del" ? "Delete" : k}
                  disabled={k === "del" && value.length === 0}
                  onPress={() => {
                    haptics.selection();
                    if (k === "del") onChange(value.slice(0, -1));
                    else if (value.length < max) onChange(value + k);
                  }}
                  style={({ pressed }) => ({
                    flex: 1,
                    height: 60,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: c.rule,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: pressed ? c.sand : c.sheet,
                  })}
                >
                  {k === "del" ? (
                    <Icon icon={IconBackspace} />
                  ) : (
                    <Txt style={{ fontFamily: FONTS.sansMedium, fontSize: 22 }}>{k}</Txt>
                  )}
                </Pressable>
              ),
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

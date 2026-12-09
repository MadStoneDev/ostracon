import { Pressable, View } from "react-native";
import { haptics } from "@/lib/haptics";
import { PIN_MAX } from "@/lib/pin";
import { useColors } from "@/theme/theme";
import { FONTS } from "@/theme/tokens";
import { IconBackspace } from "./icons";
import { Icon, Txt } from "./ui";

/** Dots and a number pad for the PIN lock. */
export function PinPad({ value, onChange, length }: { value: string; onChange: (v: string) => void; length?: number }) {
  const c = useColors();
  const max = length ?? PIN_MAX;
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"];
  return (
    <View style={{ alignItems: "center", gap: 28 }}>
      <View style={{ flexDirection: "row", gap: 14 }} accessibilityLabel={`${value.length} digits entered`}>
        {Array.from({ length: Math.max(4, length ?? Math.max(4, value.length)) }).map((_, i) => (
          <View
            key={i}
            style={{
              width: 14,
              height: 14,
              borderRadius: 7,
              borderWidth: 1.5,
              borderColor: c.ruleStrong,
              backgroundColor: i < value.length ? c.ink : "transparent",
            }}
          />
        ))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", width: 264, gap: 12, justifyContent: "center" }}>
        {keys.map((k, i) =>
          k === "" ? (
            <View key={i} style={{ width: 76, height: 64 }} />
          ) : (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={k === "del" ? "Delete" : k}
              onPress={() => {
                haptics.selection();
                if (k === "del") onChange(value.slice(0, -1));
                else if (value.length < max) onChange(value + k);
              }}
              style={({ pressed }) => ({
                width: 76,
                height: 64,
                borderRadius: 32,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: pressed ? c.sand : k === "del" ? "transparent" : c.sheet,
              })}
            >
              {k === "del" ? (
                <Icon icon={IconBackspace} tone="pencil" />
              ) : (
                <Txt style={{ fontFamily: FONTS.serifMedium, fontSize: 26 }}>{k}</Txt>
              )}
            </Pressable>
          ),
        )}
      </View>
    </View>
  );
}

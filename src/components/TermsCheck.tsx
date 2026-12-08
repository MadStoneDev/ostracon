import * as WebBrowser from "expo-web-browser";
import { Pressable, View } from "react-native";
import { WEBSITE_URL } from "@/config";
import { haptics } from "@/lib/haptics";
import { useColors } from "@/theme/theme";
import { IconCheck } from "./icons";
import { Icon, Txt } from "./ui";

/** "I agree to the Terms of Service and Privacy Policy", as on the web. */
export function TermsCheck({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel="I agree to the Terms of Service and Privacy Policy, including zero tolerance for abusive or objectionable content"
        onPress={() => {
          haptics.selection();
          onChange(!checked);
        }}
        hitSlop={10}
        style={{
          width: 26,
          height: 26,
          borderRadius: 8,
          borderWidth: 1.5,
          borderColor: checked ? c.coral : c.ruleStrong,
          backgroundColor: checked ? c.coral : c.sheet,
          alignItems: "center",
          justifyContent: "center",
          marginTop: 2,
        }}
      >
        {checked ? <Icon icon={IconCheck} size={18} tone="onCoral" /> : null}
      </Pressable>
      <Txt variant="ui" style={{ flex: 1 }}>
        I agree to the{" "}
        <Txt tone="coral" accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(`${WEBSITE_URL}/terms-of-service`)}>
          Terms of Service
        </Txt>{" "}
        and{" "}
        <Txt tone="coral" accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(`${WEBSITE_URL}/privacy-policy`)}>
          Privacy Policy
        </Txt>
        . Ostracon has zero tolerance for abuse, harassment and objectionable content: reported posts are reviewed and
        accounts that break the rules are removed.
      </Txt>
    </View>
  );
}

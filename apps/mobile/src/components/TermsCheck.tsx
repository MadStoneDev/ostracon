import { useState } from "react";
import { Pressable, View } from "react-native";
import { haptics } from "@/lib/haptics";
import { useColors } from "@/theme/theme";
import { IconCheck } from "./icons";
import { LegalSheet } from "./Legal";
import { Icon, Txt } from "./ui";
import type { LegalDocKey } from "@ostracon/shared/legal-docs";
import { MIN_AGE } from "@ostracon/shared/age";
import { SETUP } from "@ostracon/shared/account-copy";

/**
 * The Terms tick. In profile setup (`confirmAge`) it's the web's one tick
 * for "I'm 21 or older and I accept the Terms and Privacy Policy"
 * (Setup.dc.html); the zero-tolerance line is for the App Store (1.2).
 */
export function TermsCheck({
  checked,
  onChange,
  confirmAge = false,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  confirmAge?: boolean;
}) {
  const c = useColors();
  const [reading, setReading] = useState<LegalDocKey | null>(null);
  return (
    <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={`${confirmAge ? SETUP.agree.before(MIN_AGE) : "I agree to the"} Terms of Service and Privacy Policy, including zero tolerance for abusive or objectionable content`}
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
        {confirmAge ? SETUP.agree.before(MIN_AGE) : "I agree to the"}{" "}
        <Txt tone="coral" accessibilityRole="link" onPress={() => setReading("terms")}>
          Terms of Service
        </Txt>{" "}
        and{" "}
        <Txt tone="coral" accessibilityRole="link" onPress={() => setReading("privacy")}>
          Privacy Policy
        </Txt>
        . Ostracon has zero tolerance for abuse, harassment and objectionable content: reported posts are reviewed and
        accounts that break the rules are removed.
      </Txt>
      <LegalSheet doc={reading} onClose={() => setReading(null)} />
    </View>
  );
}

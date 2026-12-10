import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { KeyboardScroll } from "@/components/Keyboard";
import { PinPad } from "@/components/PinPad";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { Button, Row, Screen, Section, Sheet, Txt } from "@/components/ui";
import { WEBSITE_URL } from "@/config";
import { PIN_MIN, pinError } from "@/lib/pin";
import { checkPin, hasPin, removePin, setPin } from "@/lib/pin-store";
import { useAccounts } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";

/**
 * Security: the PIN lock (this phone only, per account) and 2FA (set up on
 * the website; the app asks for the code at sign-in).
 */
export default function Security() {
  const { current } = useAccounts();
  const toast = useToast();
  const [enabled, setEnabled] = useState(false);
  const [mode, setMode] = useState<null | "set" | "confirm" | "remove">(null);
  const [first, setFirst] = useState("");
  const [pin, setPinValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (current) hasPin(current.userId).then(setEnabled);
  }, [current]);

  if (!current) return null;

  function close() {
    setMode(null);
    setFirst("");
    setPinValue("");
    setError(null);
  }

  async function next() {
    if (!current) return;
    if (mode === "set") {
      const err = pinError(pin);
      if (err) {
        setError(err);
        return;
      }
      setFirst(pin);
      setPinValue("");
      setError(null);
      setMode("confirm");
    } else if (mode === "confirm") {
      if (pin !== first) {
        setError("Those PINs don't match. Start again.");
        setMode("set");
        setPinValue("");
        return;
      }
      await setPin(current.userId, pin);
      setEnabled(true);
      close();
      toast("PIN lock is on");
    } else if (mode === "remove") {
      if (!(await checkPin(current.userId, pin))) {
        setError("That PIN isn't right.");
        setPinValue("");
        return;
      }
      await removePin(current.userId);
      setEnabled(false);
      close();
      toast("PIN lock is off");
    }
  }

  return (
    <Screen>
      <TopBar back title="Security" search={false} />
      <KeyboardScroll contentContainerStyle={{ padding: SPACE.screen, gap: 20 }}>
        <Section
          title="PIN lock"
          footer="Asks for your PIN when you open Ostracon or come back to it after 30 seconds. It's kept on this phone only, for this account."
        >
          <Row
            label={enabled ? "Change PIN" : "Set a PIN"}
            detail={enabled ? "On" : "Off"}
            onPress={() => setMode("set")}
          />
          {enabled ? <Row label="Remove PIN" tone="danger" onPress={() => setMode("remove")} /> : null}
        </Section>
        <Section title="Two-step sign-in" footer="Set up or turn off an authenticator app on the website. The app asks for its code when you sign in.">
          <Row label="Manage on the website" onPress={() => WebBrowser.openBrowserAsync(`${WEBSITE_URL}/settings/security`)} />
        </Section>
      </KeyboardScroll>
      <Sheet
        open={mode !== null}
        onClose={close}
        title={mode === "confirm" ? "Enter it again" : mode === "remove" ? "Enter your current PIN" : "Choose a 4–6 digit PIN"}
      >
        <View style={{ padding: SPACE.screen, gap: 16, alignItems: "center" }}>
          <PinPad value={pin} onChange={setPinValue} />
          {error ? (
            <Txt variant="small" tone="danger" accessibilityRole="alert">
              {error}
            </Txt>
          ) : null}
          <Button label={mode === "remove" ? "Remove PIN" : "Next"} disabled={pin.length < PIN_MIN} onPress={next} />
        </View>
      </Sheet>
    </Screen>
  );
}

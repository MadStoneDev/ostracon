import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { PinPad } from "@/components/PinPad";
import { Button, Logo, Screen, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { PIN_MIN, attemptsLeft, failedAttempt, lockoutRemaining } from "@/lib/pin";
import { checkPin, getAttempts, saveAttempts } from "@/lib/pin-store";
import { useAccounts } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";
import { LOCK } from "@ostracon/shared/account-copy";

/** The PIN lock (Settings › Security). Kept on this device, per account. */
export default function Lock() {
  const { current, unlock, signOut } = useAccounts();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (!current) return;
    getAttempts(current.userId).then((a) => setWait(lockoutRemaining(a, Date.now())));
  }, [current]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setInterval(() => setWait((w) => Math.max(0, w - 1000)), 1000);
    return () => clearInterval(t);
  }, [wait]);

  async function tryPin() {
    if (!current || pin.length < PIN_MIN || wait > 0) return;
    if (await checkPin(current.userId, pin)) {
      await saveAttempts(current.userId, { failures: 0, lockedUntil: 0 });
      haptics.success();
      unlock();
      return;
    }
    haptics.warning();
    const next = failedAttempt(await getAttempts(current.userId), Date.now());
    await saveAttempts(current.userId, next);
    setPin("");
    const remaining = lockoutRemaining(next, Date.now());
    setWait(remaining);
    setError(remaining > 0 ? null : `That PIN isn't right. ${attemptsLeft(next)} tries left before a short wait.`);
  }

  if (!current) return null;

  return (
    <Screen edges={["top", "bottom"]}>
      <View style={{ flex: 1, paddingHorizontal: 24, paddingVertical: SPACE.screen, justifyContent: "center", gap: 16 }}>
        <Logo size={48} />
        {/* No account names, avatars or switcher here (api.md › Multiple accounts). */}
        <Txt variant="display" accessibilityRole="header">
          {LOCK.title}
        </Txt>
        <Txt variant="ui" tone="pencil">
          {wait > 0 ? `Too many tries. Try again in ${Math.ceil(wait / 1000)}s.` : LOCK.intro}
        </Txt>
        <PinPad value={pin} onChange={setPin} />
        {error ? (
          <Txt variant="small" tone="danger" accessibilityRole="alert">
            {error}
          </Txt>
        ) : null}
        {/* PINs are 4 to 6 digits here (kept on this phone), so there's an Unlock button. */}
        <Button label="Unlock" size="lg" full disabled={pin.length < PIN_MIN || wait > 0} onPress={tryPin} />
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", justifyContent: "space-between" }}>
          <Button label={LOCK.forgot} kind="ghost" size="sm" onPress={() => signOut(current.userId)} />
          <Button label="Need help now?" kind="ghost" size="sm" onPress={() => router.push("/help")} />
        </View>
      </View>
    </Screen>
  );
}

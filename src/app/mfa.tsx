import { useState } from "react";
import { View } from "react-native";
import { Button, Field, Screen, Txt } from "@/components/ui";
import { useAccounts } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";

/** Two-factor: the account has a TOTP factor, so the session needs aal2. */
export default function Mfa() {
  const { supabase, refresh, signOut } = useAccounts();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function verify() {
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { data: factors } = await supabase.auth.mfa.listFactors();
    const factor = factors?.totp?.find((f) => f.status === "verified");
    if (!factor) {
      setBusy(false);
      setError("No authenticator is set up for this account.");
      return;
    }
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.trim() });
    setBusy(false);
    if (verifyError) {
      setError("That code didn't work. Check your authenticator app and try again.");
      return;
    }
    await refresh();
  }

  return (
    <Screen edges={["top", "bottom"]}>
      <View style={{ padding: SPACE.screen, gap: 16 }}>
        <Txt variant="title" accessibilityRole="header">
          Two-step sign-in
        </Txt>
        <Txt variant="ui" tone="pencil">
          Enter the 6-digit code from your authenticator app.
        </Txt>
        <Field
          label="Code"
          value={code}
          onChangeText={(t) => setCode(t.replace(/\D/g, ""))}
          keyboardType="number-pad"
          maxLength={6}
          textContentType="oneTimeCode"
          error={error}
          onSubmitEditing={verify}
        />
        <Button label="Continue" size="lg" full loading={busy} onPress={verify} />
        <Button label="Sign out" kind="ghost" onPress={() => signOut()} />
      </View>
    </Screen>
  );
}

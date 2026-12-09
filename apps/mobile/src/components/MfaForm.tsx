import type { SupabaseClient } from "@supabase/supabase-js";
import { useState } from "react";
import { View } from "react-native";
import { Button, Field, Txt } from "./ui";

/**
 * Two-step sign-in: the account has a TOTP factor and the session is aal1.
 * Verifies the authenticator code with supabase-js (challenge and verify),
 * which leaves the client with an aal2 session. Used by the sign-in gate
 * and when a request is refused with `mfa_required`.
 */
export function MfaForm({
  supabase,
  onDone,
  onSignOut,
  onCancel,
}: {
  supabase: SupabaseClient;
  onDone: () => void | Promise<void>;
  onSignOut: () => void;
  onCancel?: () => void;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function verify() {
    if (busy) return;
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { data: factors } = await supabase.auth.mfa.listFactors();
      const factor = factors?.totp?.find((f) => f.status === "verified");
      if (!factor) {
        setError("No authenticator is set up for this account. Sign out and sign in on the website.");
        return;
      }
      const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.trim() });
      if (verifyError) {
        setError("That code didn't work. Check your authenticator app and try again.");
        return;
      }
      await onDone();
    } catch {
      setError("Couldn't reach Ostracon. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 16 }}>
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
        autoComplete="one-time-code"
        error={error}
        onSubmitEditing={verify}
      />
      <Button label="Continue" size="lg" full loading={busy} onPress={verify} />
      {onCancel ? <Button label="Not now" kind="ghost" onPress={onCancel} /> : null}
      <Button label="Sign out" kind="ghost" onPress={onSignOut} />
    </View>
  );
}

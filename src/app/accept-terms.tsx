import { useState } from "react";
import { ScrollView } from "react-native";
import { TermsCheck } from "@/components/TermsCheck";
import { Button, Screen, Txt } from "@/components/ui";
import { PRIVACY_LAST_UPDATED, PRIVACY_VERSION, TERMS_LAST_UPDATED, TERMS_VERSION } from "@/lib/shared/legal";
import { useAccounts } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";

/** Updated Terms: as the web's /accept-terms (accept_terms(), migration 004). */
export default function AcceptTerms() {
  const { supabase, refresh, signOut } = useAccounts();
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    if (!supabase) return;
    if (!accepted) {
      setError("Please tick the box to accept the Terms and Privacy Policy.");
      return;
    }
    setBusy(true);
    const { error: rpcError } = await supabase.rpc("accept_terms", {
      p_terms_version: TERMS_VERSION,
      p_privacy_version: PRIVACY_VERSION,
    });
    setBusy(false);
    if (rpcError) {
      setError("We couldn't save that. Please try again.");
      return;
    }
    await refresh();
  }

  return (
    <Screen edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={{ padding: SPACE.screen, gap: 18 }}>
        <Txt variant="title" accessibilityRole="header">
          We've updated our Terms
        </Txt>
        <Txt variant="ui" tone="pencil">
          The Terms of Service (updated {TERMS_LAST_UPDATED}) and Privacy Policy (updated {PRIVACY_LAST_UPDATED})
          have changed. Please read them and accept to keep using Ostracon.
        </Txt>
        <TermsCheck checked={accepted} onChange={setAccepted} />
        {error ? (
          <Txt variant="small" tone="danger" accessibilityRole="alert">
            {error}
          </Txt>
        ) : null}
        <Button label="Accept and continue" size="lg" full loading={busy} disabled={!accepted} onPress={accept} />
        <Button label="Sign out" kind="ghost" onPress={() => signOut()} style={{ alignSelf: "center" }} />
      </ScrollView>
    </Screen>
  );
}

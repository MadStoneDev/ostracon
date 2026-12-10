import {  } from "react-native";
import { KeyboardScroll } from "@/components/Keyboard";
import { MfaForm } from "@/components/MfaForm";
import { Screen } from "@/components/ui";
import { useAccounts } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";

/** Two-factor: the account has a TOTP factor, so the session needs aal2. */
export default function Mfa() {
  const { supabase, refresh, signOut } = useAccounts();
  if (!supabase) return null;
  return (
    <Screen edges={["top", "bottom"]}>
      <KeyboardScroll contentContainerStyle={{ padding: SPACE.screen }}>
        <MfaForm supabase={supabase} onDone={refresh} onSignOut={() => signOut()} />
      </KeyboardScroll>
    </Screen>
  );
}

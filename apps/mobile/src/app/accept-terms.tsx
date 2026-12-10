import {  } from "react-native";
import { KeyboardScroll } from "@/components/Keyboard";
import { TermsForm } from "@/components/TermsForm";
import { Screen } from "@/components/ui";
import { useAccounts } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";

/** Updated Terms: as the web's /accept-terms, through /api/account/terms. */
export default function AcceptTerms() {
  const { api, refresh, signOut } = useAccounts();
  return (
    <Screen edges={["top", "bottom"]}>
      <KeyboardScroll contentContainerStyle={{ padding: SPACE.screen }}>
        <TermsForm api={api} onDone={refresh} onSignOut={() => signOut()} />
      </KeyboardScroll>
    </Screen>
  );
}

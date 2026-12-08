import { ScrollView } from "react-native";
import { TermsForm } from "@/components/TermsForm";
import { Screen } from "@/components/ui";
import { useAccounts } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";

/** Updated Terms: as the web's /accept-terms, through /api/account/terms. */
export default function AcceptTerms() {
  const { api, refresh, signOut } = useAccounts();
  return (
    <Screen edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={{ padding: SPACE.screen }}>
        <TermsForm api={api} onDone={refresh} onSignOut={() => signOut()} />
      </ScrollView>
    </Screen>
  );
}

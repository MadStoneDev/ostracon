import { useLocalSearchParams } from "expo-router";
import { ScrollView } from "react-native";
import { LegalText } from "@/components/Legal";
import { TopBar } from "@/components/TopBar";
import { Screen } from "@/components/ui";
import { openPath } from "@/lib/open";
import { SPACE } from "@/theme/tokens";
import { LEGAL_DOCS, isLegalDocKey } from "@ostracon/shared/legal-docs";

/** The Terms of Service and Privacy Policy, from Settings, Help and links (F.37). */
export default function LegalScreen() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const key = isLegalDocKey(doc) ? doc : "terms";
  return (
    <Screen>
      <TopBar back title={LEGAL_DOCS[key].title} search={false} />
      <ScrollView contentContainerStyle={{ padding: SPACE.screen, paddingBottom: 48 }}>
        <LegalText doc={key} onSitePath={openPath} />
      </ScrollView>
    </Screen>
  );
}

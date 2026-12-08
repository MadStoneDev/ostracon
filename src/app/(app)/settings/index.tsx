import { router } from "expo-router";
import { ScrollView } from "react-native";
import { CrisisPanel } from "@/components/CrisisPanel";
import { IconLock, IconUsers } from "@/components/icons";
import { TopBar } from "@/components/TopBar";
import { Row, Screen, Section, Txt } from "@/components/ui";
import { APP_VERSION } from "@/config";
import { SPACE } from "@/theme/tokens";

/** Settings: the help card first (DESIGN.md), then the sections. */
export default function Settings() {
  return (
    <Screen>
      <TopBar back title="Settings" search={false} />
      <ScrollView contentContainerStyle={{ padding: SPACE.screen, gap: 20 }}>
        <CrisisPanel context="help" />
        <Section title="Account">
          <Row icon={IconUsers} label="Signed-in accounts" onPress={() => router.push("/settings/accounts")} />
          <Row icon={IconLock} label="Security" detail="PIN lock and two-step sign-in" onPress={() => router.push("/settings/security")} />
        </Section>
        <Txt variant="meta" style={{ textAlign: "center" }}>
          Ostracon {APP_VERSION}
        </Txt>
      </ScrollView>
    </Screen>
  );
}

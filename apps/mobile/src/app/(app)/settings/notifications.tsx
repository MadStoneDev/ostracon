import * as Notifications from "expo-notifications";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, ScrollView } from "react-native";
import { TopBar } from "@/components/TopBar";
import { Button, Row, Screen, Section, ToggleRow, Txt } from "@/components/ui";
import { saveLabel, useSettings } from "@/hooks/useSettings";
import { PUSH_SWITCHES } from "@/lib/settings";
import { openWebsite } from "@/lib/open";
import { syncRegistration } from "@/push/registration";
import { useAccounts } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";

/** Which pushes this account gets (the same switches as the web). */
export default function NotificationSettings() {
  const { settings, status, update } = useSettings();
  const { list } = useAccounts();
  const [perm, setPerm] = useState<Notifications.NotificationPermissionsStatus | null>(null);

  useFocusEffect(
    useCallback(() => {
      Notifications.getPermissionsAsync().then(setPerm);
    }, []),
  );

  async function allow() {
    const r = perm?.canAskAgain ? await Notifications.requestPermissionsAsync() : null;
    if (r?.granted) {
      setPerm(r);
      syncRegistration(list.accounts.map((a) => a.userId)).catch(() => {});
    } else Linking.openSettings();
  }

  return (
    <Screen>
      <TopBar back title="Notifications" search={false} />
      <ScrollView contentContainerStyle={{ padding: SPACE.screen, gap: 20 }}>
        {perm && !perm.granted ? (
          <Section title="This phone">
            <Txt variant="small" style={{ padding: 12 }}>
              Notifications are off for Ostracon on this phone.
            </Txt>
            <Button label={perm.canAskAgain ? "Turn on notifications" : "Open phone settings"} kind="secondary" onPress={allow} style={{ margin: 12, marginTop: 0 }} />
          </Section>
        ) : null}
        <Section title="Push notifications for this account" footer={saveLabel(status) ?? "These follow you to the website and other phones."}>
          {PUSH_SWITCHES.map((sw) => (
            <ToggleRow
              key={sw.key}
              label={sw.label}
              value={settings.push_notifications[sw.key] !== false}
              onChange={(v) => update({ push_notifications: { ...settings.push_notifications, [sw.key]: v } })}
            />
          ))}
        </Section>
        <Section title="Email">
          <Row label="Email notifications and digests" detail="On the website" onPress={() => openWebsite("/settings/notifications")} />
        </Section>
      </ScrollView>
    </Screen>
  );
}

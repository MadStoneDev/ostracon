import { webOnly } from "@/components/WebOnly";
import * as Notifications from "expo-notifications";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { TopBar } from "@/components/TopBar";
import { Button, Screen, Section, Segmented, ToggleRow, Txt } from "@/components/ui";
import { saveLabel, useSettings } from "@/hooks/useSettings";
import { PUSH_SWITCHES } from "@/lib/settings";
import { syncRegistration } from "@/push/registration";
import { useAccounts, useSession } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";
import { EMAIL_DIGEST_OPTIONS, NOTIFICATIONS } from "@ostracon/shared/account-copy";

/** Which pushes this account gets, and the email digest (the same settings as the web). */
function NotificationSettings() {
  const { settings, status, update } = useSettings();
  const { list } = useAccounts();
  const { profile } = useSession();
  const isStaff = !!(profile?.is_admin || profile?.is_moderator);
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
        <Section title={NOTIFICATIONS.pushTitle} footer={NOTIFICATIONS.pushFooter}>
          {PUSH_SWITCHES.filter((sw) => !sw.staffOnly || isStaff).map((sw) => (
            <ToggleRow
              key={sw.key}
              label={sw.label}
              value={settings.push_notifications[sw.key] !== false}
              onChange={(v) => update({ push_notifications: { ...settings.push_notifications, [sw.key]: v } })}
            />
          ))}
        </Section>
        <Section title={NOTIFICATIONS.emailTitle} footer={saveLabel(status)}>
          <View style={{ padding: 12, gap: 8 }}>
            <Txt variant="uiStrong">{NOTIFICATIONS.digest}</Txt>
            <Segmented
              options={EMAIL_DIGEST_OPTIONS}
              value={settings.email_digest_frequency}
              onChange={(v) => update({ email_digest_frequency: v })}
            />
          </View>
        </Section>
      </ScrollView>
    </Screen>
  );
}

export default webOnly("notifications", "Notifications", NotificationSettings);

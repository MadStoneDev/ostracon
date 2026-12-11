import { router } from "expo-router";
import { Alert, ScrollView, View } from "react-native";
import { IconCheck, IconLogout, IconUserPlus } from "@/components/icons";
import { TopBar } from "@/components/TopBar";
import { Avatar, Button, Icon, Row, Screen, Section, Txt } from "@/components/ui";
import { MAX_ACCOUNTS, accountLabel, canAddAccount, otherAccounts } from "@/lib/accounts";
import { haptics } from "@/lib/haptics";
import { useAccounts } from "@/state/accounts";
import { useRefreshUnreadOnFocus, useUnread } from "@/state/unread";
import { useColors } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";
import { ACCOUNTS, signOutLabel } from "@ostracon/shared/account-copy";

/**
 * Signed-in accounts, as on the web (apps/web/src/components/settings/
 * signed-in-accounts.tsx): the current account ticked, the others with
 * unread counts and Switch; add another (up to five), sign out of this one
 * or of all of them.
 */
export default function Accounts() {
  const c = useColors();
  const { list, current, switchTo, signOut } = useAccounts();
  const unread = useUnread();
  useRefreshUnreadOnFocus();
  if (!current) return null;
  const others = otherAccounts(list);
  const total = list.accounts.length;

  function confirmSignOutAll() {
    Alert.alert(ACCOUNTS.signOutAllTitle, ACCOUNTS.signOutAllBody(total, "phone"), [
      { text: "Cancel", style: "cancel" },
      {
        text: ACCOUNTS.signOutAllConfirm,
        style: "destructive",
        onPress: async () => {
          for (const a of [...others, current!]) await signOut(a.userId);
        },
      },
    ]);
  }

  return (
    <Screen>
      <TopBar back title="Signed-in accounts" search={false} />
      <ScrollView contentContainerStyle={{ padding: SPACE.screen, gap: 16 }}>
        <Txt variant="ui" tone="pencil">
          You can be signed in to up to {MAX_ACCOUNTS} accounts on this phone and switch between them from the menu (tap the logo).
          Each one keeps its own sign-in, PIN and notifications.
        </Txt>
        <Section>
          <View
            accessibilityState={{ selected: true }}
            style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 8 }}
          >
            <Avatar uri={current.avatarUrl} name={current.username ?? current.email} size={36} />
            <View style={{ flex: 1 }}>
              <Txt variant="uiStrong" numberOfLines={1}>
                {accountLabel(current)}
              </Txt>
              <Txt variant="meta">{ACCOUNTS.current}</Txt>
            </View>
            <Icon icon={IconCheck} size={20} tone="coral" />
          </View>
          {others.map((a) => {
            const count = unread.others[a.userId] ?? 0;
            return (
              <View
                key={a.userId}
                style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 8 }}
              >
                <Avatar uri={a.avatarUrl} name={a.username ?? a.email} size={36} />
                <View style={{ flex: 1 }}>
                  <Txt variant="uiStrong" numberOfLines={1}>
                    {accountLabel(a)}
                  </Txt>
                  <Txt variant="meta" numberOfLines={1}>
                    {a.username ? `@${a.username}` : a.email}
                  </Txt>
                </View>
                {count > 0 ? (
                  <View
                    accessibilityLabel={`${count} unread`}
                    style={{
                      minWidth: 22,
                      height: 22,
                      paddingHorizontal: 7,
                      borderRadius: RADII.pill,
                      backgroundColor: c.coral,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Txt variant="small" tone="onCoral" style={{ fontFamily: FONTS.sansSemibold, fontSize: 12 }}>
                      {count > 99 ? "99+" : count}
                    </Txt>
                  </View>
                ) : null}
                <Button
                  label="Switch"
                  kind="secondary"
                  size="sm"
                  accessibilityLabel={`Switch to ${a.username ? `@${a.username}` : a.email}`}
                  onPress={() => {
                    haptics.selection();
                    switchTo(a.userId);
                  }}
                />
              </View>
            );
          })}
        </Section>
        <Txt variant="small" tone="pencil">
          {ACCOUNTS.count(total, MAX_ACCOUNTS)}
        </Txt>
        <Section>
          {canAddAccount(list) ? (
            <Row link icon={IconUserPlus} label={ACCOUNTS.add} onPress={() => router.push("/add-account")} />
          ) : (
            <Txt variant="ui" tone="pencil" style={{ padding: 16 }}>
              {ACCOUNTS.full(MAX_ACCOUNTS, "phone")}
            </Txt>
          )}
          <Row icon={IconLogout} label={signOutLabel(current.username, total > 1)} onPress={() => signOut(current.userId)} />
          {total > 1 ? <Row label={ACCOUNTS.signOutAll} tone="danger" onPress={confirmSignOutAll} /> : null}
        </Section>
      </ScrollView>
    </Screen>
  );
}

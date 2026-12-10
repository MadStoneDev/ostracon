import { router } from "expo-router";
import { ScrollView } from "react-native";
import { IconLogout, IconUserPlus } from "@/components/icons";
import { TopBar } from "@/components/TopBar";
import { Avatar, Row, Screen, Section, Txt } from "@/components/ui";
import { MAX_ACCOUNTS, accountLabel, canAddAccount } from "@/lib/accounts";
import { haptics } from "@/lib/haptics";
import { useAccounts } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";

/** Signed-in accounts: switch, add (up to five) and sign out of each. */
export default function Accounts() {
  const { list, current, switchTo, signOut } = useAccounts();
  return (
    <Screen>
      <TopBar back title="Signed-in accounts" search={false} />
      <ScrollView contentContainerStyle={{ padding: SPACE.screen, gap: 20 }}>
        <Txt variant="ui" tone="pencil">
          You can be signed in to up to {MAX_ACCOUNTS} accounts on this phone and switch between them from the menu (tap the logo).
          Each one keeps its own sign-in, PIN and notifications.
        </Txt>
        <Section title="Accounts">
          {list.accounts.map((a) => (
            <Row
              key={a.userId}
              label={accountLabel(a)}
              detail={a.userId === current?.userId ? "Current account" : a.email}
              right={<Avatar uri={a.avatarUrl} name={a.username} size={32} />}
              onPress={
                a.userId === current?.userId
                  ? undefined
                  : () => {
                      haptics.selection();
                      switchTo(a.userId);
                    }
              }
            />
          ))}
          {canAddAccount(list) ? (
            <Row icon={IconUserPlus} label="Add an account" onPress={() => router.push("/add-account")} />
          ) : null}
        </Section>
        <Section title="Sign out">
          {list.accounts.map((a) => (
            <Row key={a.userId} icon={IconLogout} tone="danger" label={`Sign out of ${accountLabel(a)}`} onPress={() => signOut(a.userId)} />
          ))}
        </Section>
      </ScrollView>
    </Screen>
  );
}

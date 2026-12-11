import { Linking, ScrollView, View } from "react-native";
import { Button, Logo, Screen, Txt } from "@/components/ui";
import { openWebsite } from "@/lib/open";
import { useAccounts } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";
import { RESTRICTED } from "@ostracon/shared/account-copy";

/**
 * Suspended, banned or deactivated (System.dc.html), as the web's /error
 * page: who and until when, Appeal this decision, Contact support and Sign
 * out, and the help line. The rule and the moderator's note are only on the
 * website for now (the app's profile read doesn't include them).
 */
export default function Restricted() {
  const { profile, signOut } = useAccounts();
  const status = profile?.account_status;
  const reason = status === "banned" ? "banned" : status === "deactivated" ? "deactivated" : "suspended";
  const until = profile?.suspended_until ? new Date(profile.suspended_until) : null;
  const ends = until && !Number.isNaN(until.getTime()) ? until.toLocaleString() : null;
  const who = profile?.username ? `@${profile.username}` : "your account";

  const title = RESTRICTED[reason].title;
  const body =
    reason === "suspended"
      ? `A moderator suspended ${who} ${ends ? `until ${ends}` : RESTRICTED.noEnd}.`
      : reason === "banned"
        ? `A moderator banned ${who}.`
        : RESTRICTED.deactivated.body;
  const more = reason === "suspended" ? RESTRICTED.suspended.more(!!ends) : reason === "banned" ? RESTRICTED.banned.more : null;

  return (
    <Screen edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingVertical: SPACE.screen, justifyContent: "center", gap: 14 }}>
        <Logo size={48} />
        <Txt variant="display" accessibilityRole="header">
          {title}
        </Txt>
        <Txt variant="ui" tone="pencil" style={{ fontSize: 16, lineHeight: 25 }}>
          {body}
        </Txt>
        {more ? (
          <Txt variant="ui" tone="pencil">
            {more}
          </Txt>
        ) : null}
        {reason !== "deactivated" ? <Button label={RESTRICTED.appeal} size="lg" full onPress={() => openWebsite("/appeal")} /> : null}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Button label={RESTRICTED.support} kind="ghost" size="sm" onPress={() => openWebsite("/support")} />
          <Button label={RESTRICTED.signOut} kind="ghost" size="sm" onPress={() => signOut()} />
        </View>
        <Txt variant="small" tone="pencil">
          Need to talk to someone now? Lifeline{" "}
          <Txt variant="small" accessibilityRole="link" style={{ textDecorationLine: "underline" }} onPress={() => Linking.openURL("tel:131114")}>
            13 11 14
          </Txt>{" "}
          · Emergency{" "}
          <Txt variant="small" accessibilityRole="link" style={{ textDecorationLine: "underline" }} onPress={() => Linking.openURL("tel:000")}>
            000
          </Txt>
        </Txt>
      </ScrollView>
    </Screen>
  );
}

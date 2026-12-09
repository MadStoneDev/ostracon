import * as WebBrowser from "expo-web-browser";
import { View } from "react-native";
import { Button, Logo, Screen, Txt } from "@/components/ui";
import { WEBSITE_URL } from "@/config";
import { SUPPORT_EMAIL } from "@ostracon/shared/legal";
import { useAccounts } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";

/** Suspended or banned: as the web's /error page, with the appeal link. */
export default function Restricted() {
  const { profile, signOut } = useAccounts();
  const banned = profile?.account_status === "banned";
  const until = profile?.suspended_until ? new Date(profile.suspended_until) : null;
  return (
    <Screen edges={["top", "bottom"]}>
      <View style={{ flex: 1, padding: SPACE.screen, justifyContent: "center", gap: 16 }}>
        <Logo size={48} />
        <Txt variant="title" accessibilityRole="header">
          {banned ? "This account has been banned" : "This account is suspended"}
        </Txt>
        <Txt variant="body">
          {banned
            ? "It broke Ostracon's rules and can no longer post, comment or message."
            : until
              ? `You can't post, comment or message until ${until.toLocaleString()}.`
              : "You can't post, comment or message for now."}
        </Txt>
        <Txt variant="ui" tone="pencil">
          If you think this is a mistake, you can appeal on the website or email {SUPPORT_EMAIL}.
        </Txt>
        <Button label="Appeal on the website" kind="secondary" onPress={() => WebBrowser.openBrowserAsync(`${WEBSITE_URL}/appeal`)} />
        <Button label="Sign out" onPress={() => signOut()} />
      </View>
    </Screen>
  );
}

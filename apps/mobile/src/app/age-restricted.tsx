import { Linking, ScrollView, View } from "react-native";
import { Button, Logo, Screen, Txt } from "@/components/ui";
import { MIN_AGE } from "@ostracon/shared/age";
import { AGE_RESTRICTED } from "@ostracon/shared/account-copy";
import { YOUNG_PEOPLE_HELP_LINES } from "@ostracon/shared/crisis-resources";
import { otherAccounts } from "@/lib/accounts";
import { openWebsite } from "@/lib/open";
import { useAccounts } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";

/**
 * Under 21 (System.dc.html), as the web's /age-restricted: help lines for
 * young people in a tinted box (Kids Helpline first), Contact support and
 * Sign out. Other accounts on this phone can be switched to.
 */
export default function AgeRestricted() {
  const c = useColors();
  const { signOut, list, switchTo } = useAccounts();
  const others = otherAccounts(list);
  return (
    <Screen edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingVertical: SPACE.screen, justifyContent: "center", gap: 14 }}>
        <Logo size={48} />
        <Txt variant="display" accessibilityRole="header">
          {AGE_RESTRICTED.title(MIN_AGE)}
        </Txt>
        <Txt variant="ui" tone="pencil" style={{ fontSize: 16, lineHeight: 25 }}>
          {AGE_RESTRICTED.body}
        </Txt>
        <View
          style={{ backgroundColor: c.coralTint, borderColor: c.coral, borderWidth: 1, borderRadius: RADII.input, padding: 14, gap: 10 }}
        >
          <Txt variant="uiStrong" accessibilityRole="header">
            {AGE_RESTRICTED.help}
          </Txt>
          {YOUNG_PEOPLE_HELP_LINES.map((line) => (
            <View key={line.name} style={{ gap: 2 }}>
              <Txt variant="ui">
                {line.name}{" "}
                <Txt
                  variant="ui"
                  accessibilityRole="link"
                  accessibilityLabel={`Call ${line.name}, ${line.phone}`}
                  style={{ fontFamily: FONTS.sansSemibold, textDecorationLine: "underline" }}
                  onPress={() => Linking.openURL(`tel:${line.tel}`)}
                >
                  {line.phone}
                </Txt>
                {line.web ? (
                  <>
                    {"  "}
                    <Txt
                      variant="ui"
                      accessibilityRole="link"
                      accessibilityLabel={`${line.name} website`}
                      style={{ textDecorationLine: "underline" }}
                      onPress={() => Linking.openURL(line.web)}
                    >
                      Website
                    </Txt>
                  </>
                ) : null}
              </Txt>
              <Txt variant="small">{line.detail}</Txt>
            </View>
          ))}
        </View>
        {others.map((a) => (
          <Button key={a.userId} label={`Switch to @${a.username ?? a.email}`} kind="secondary" onPress={() => switchTo(a.userId)} />
        ))}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Button label={AGE_RESTRICTED.support} kind="ghost" size="sm" onPress={() => openWebsite("/support")} />
          <Button label={AGE_RESTRICTED.signOut} kind="ghost" size="sm" onPress={() => signOut()} />
        </View>
      </ScrollView>
    </Screen>
  );
}

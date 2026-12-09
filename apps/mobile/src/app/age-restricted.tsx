import { View } from "react-native";
import { Button, Logo, Screen, Txt } from "@/components/ui";
import { MIN_AGE } from "@ostracon/shared/age";
import { otherAccounts } from "@/lib/accounts";
import { useAccounts } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";

export default function AgeRestricted() {
  const { signOut, list, switchTo } = useAccounts();
  const others = otherAccounts(list);
  return (
    <Screen edges={["top", "bottom"]}>
      <View style={{ flex: 1, padding: SPACE.screen, justifyContent: "center", gap: 16 }}>
        <Logo size={48} />
        <Txt variant="title" accessibilityRole="header">
          Ostracon is for adults {MIN_AGE} and over
        </Txt>
        <Txt variant="body">
          Based on the date of birth on this account, you can't use Ostracon yet. If that date is wrong, contact
          support from the website.
        </Txt>
        {others.map((a) => (
          <Button key={a.userId} label={`Switch to @${a.username ?? a.email}`} kind="secondary" onPress={() => switchTo(a.userId)} />
        ))}
        <Button label="Sign out" onPress={() => signOut()} />
      </View>
    </Screen>
  );
}

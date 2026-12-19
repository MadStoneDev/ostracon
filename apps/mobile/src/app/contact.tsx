import { Linking, Platform, View } from "react-native";
import { ContactForm } from "@/components/ContactForm";
import { IconX } from "@/components/icons";
import { KeyboardScroll } from "@/components/Keyboard";
import { Button, IconButton, Screen, Txt } from "@/components/ui";
import { useSwipeDown } from "@/components/useSwipeDown";
import { closeScreen } from "@/lib/nav";
import { useAccounts } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";
import { HELP_COPY, HELP_FAQS, helpAnswerText } from "@ostracon/shared/help";
import { SUPPORT_EMAIL } from "@ostracon/shared/legal";

/**
 * Contact us outside the app's own stack (F.37): suspended, banned and
 * under-21 accounts get the form; signed out ("Trouble signing in?"), the
 * sign-in answer and our address, since the form needs an account.
 */
export default function Contact() {
  const { current, supabase } = useAccounts();
  const swipe = useSwipeDown(closeScreen, Platform.OS === "android");
  const signIn = HELP_FAQS[0];
  return (
    <Screen edges={["top", "bottom"]}>
      <View {...swipe.panHandlers} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 8 }}>
        <View style={{ width: 44 }} />
        <Txt variant="uiStrong" accessibilityRole="header">
          {HELP_COPY.contactTitle}
        </Txt>
        <IconButton icon={IconX} label="Close" onPress={() => closeScreen()} />
      </View>
      <KeyboardScroll contentContainerStyle={{ padding: SPACE.screen, gap: 16, paddingBottom: 48 }}>
        {current && supabase ? (
          <ContactForm />
        ) : (
          <>
            <Txt variant="heading" accessibilityRole="header">
              {signIn.q}
            </Txt>
            <Txt variant="ui">{helpAnswerText(signIn.a)}</Txt>
            <Txt variant="ui">Still stuck? Write to {SUPPORT_EMAIL} from the email address on your account.</Txt>
            <Button label="Email us" size="lg" full onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => {})} />
          </>
        )}
      </KeyboardScroll>
    </Screen>
  );
}

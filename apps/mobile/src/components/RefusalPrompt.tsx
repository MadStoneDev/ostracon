import { useCallback } from "react";
import { KeyboardAvoidingView, Modal, Platform, ScrollView, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useAccounts } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";
import { MfaForm } from "./MfaForm";
import { TermsForm } from "./TermsForm";
import { IconX } from "./icons";
import { IconButton, Screen } from "./ui";
import { useSwipeDown } from "./useSwipeDown";

/**
 * When a request is refused with `mfa_required` or `terms_required`, ask
 * for the two-step code or show the current Terms over whatever is on
 * screen; the refused requests are sent again once it's done ("Not now"
 * lets them fail with the server's message).
 */
export function RefusalPrompt() {
  const { prompt, settlePrompt, supabase, api, signOut } = useAccounts();
  const cancel = useCallback(() => settlePrompt(false), [settlePrompt]);
  // "Not now", the X, Android's back button and a swipe down all cancel.
  const swipe = useSwipeDown(cancel, !!prompt);
  if (!prompt || !supabase) return null;
  const done = () => settlePrompt(true);
  const out = () => {
    settlePrompt(false);
    signOut();
  };
  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={cancel}>
      <SafeAreaProvider>
        <Screen edges={["top", "bottom"]}>
          <View {...swipe.panHandlers} style={{ flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: 8, minHeight: 44 }}>
            <IconButton icon={IconX} label="Not now" onPress={cancel} />
          </View>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
            <ScrollView contentContainerStyle={{ padding: SPACE.screen }} keyboardShouldPersistTaps="handled">
              {prompt.code === "mfa_required" ? (
                <MfaForm supabase={supabase} onDone={done} onCancel={cancel} onSignOut={out} />
              ) : (
                <TermsForm api={api} versions={prompt} onDone={done} onCancel={cancel} onSignOut={out} />
              )}
            </ScrollView>
          </KeyboardAvoidingView>
        </Screen>
      </SafeAreaProvider>
    </Modal>
  );
}

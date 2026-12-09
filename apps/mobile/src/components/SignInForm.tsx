import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { isEmail, requestCode, verifyCode } from "@/api/auth";
import { WEBSITE_URL } from "@/config";
import { haptics } from "@/lib/haptics";
import { MAX_ACCOUNTS } from "@/lib/accounts";
import { MIN_AGE } from "@ostracon/shared/age";
import { useAccounts } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";
import { IconChevronLeft, IconX } from "./icons";
import { Button, Field, IconButton, Logo, Txt } from "./ui";
import { closeScreen } from "@/lib/nav";
import { useSwipeDown } from "./useSwipeDown";

/** Email, then the one-time code. Used to sign in and to add an account. */
export function SignInForm({ mode }: { mode: "first" | "add" }) {
  const { addSession, list } = useAccounts();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const full = mode === "add" && list.accounts.length >= MAX_ACCOUNTS;
  // Adding an account opens as a modal: Android has no swipe-down for
  // those (iOS closes them natively).
  const swipe = useSwipeDown(closeScreen, mode === "add" && Platform.OS === "android");

  async function send() {
    setError(null);
    if (!isEmail(email)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (list.accounts.some((a) => a.email.toLowerCase() === email.trim().toLowerCase())) {
      setError("You're already signed in to that account. Switch to it from your avatar.");
      return;
    }
    setBusy(true);
    const result = await requestCode(email);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setStep("code");
    setNotice(`We sent a code to ${email.trim()}. It works once and expires soon.`);
  }

  async function verify() {
    setError(null);
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Enter the 6-digit code from the email.");
      return;
    }
    setBusy(true);
    const result = await verifyCode(email, code);
    if (!result.ok) {
      setBusy(false);
      setError(result.error);
      return;
    }
    const added = await addSession(result.session);
    setBusy(false);
    if (!added.ok) {
      setError(added.error);
      return;
    }
    haptics.success();
    if (mode === "add" && router.canGoBack()) router.back();
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: SPACE.screen, gap: 20, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View
          {...swipe.panHandlers}
          style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 44 }}
        >
          {step === "code" ? (
            <IconButton icon={IconChevronLeft} label="Use a different email" onPress={() => setStep("email")} />
          ) : (
            <View />
          )}
          {mode === "add" ? <IconButton icon={IconX} label="Close" onPress={() => closeScreen()} /> : null}
        </View>
        <View style={{ alignItems: "center", gap: 14, marginTop: 12 }}>
          <Logo size={64} />
          <Txt variant="title" accessibilityRole="header" style={{ textAlign: "center" }}>
            {mode === "add" ? "Add an account" : "Welcome to Ostracon"}
          </Txt>
          <Txt variant="ui" tone="pencil" style={{ textAlign: "center" }}>
            {step === "email"
              ? "Sign in or create an account with your email. We'll send you a one-time code: no passwords."
              : notice}
          </Txt>
        </View>

        {full ? (
          <Txt variant="ui" tone="danger" accessibilityRole="alert">
            You can be signed in to {MAX_ACCOUNTS} accounts at once. Sign out of one in Settings to add another.
          </Txt>
        ) : step === "email" ? (
          <View style={{ gap: 14 }}>
            <Field
              label="Email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              returnKeyType="send"
              onSubmitEditing={send}
              error={error}
              placeholder="you@example.com"
            />
            <Button label="Send my code" kind="primary" size="lg" full loading={busy} onPress={send} />
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            <Field
              label="Code"
              value={code}
              onChangeText={(t) => setCode(t.replace(/\D/g, ""))}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              maxLength={6}
              returnKeyType="done"
              onSubmitEditing={verify}
              error={error}
              style={{ fontSize: 22, letterSpacing: 6, textAlign: "center" }}
            />
            <Button label="Sign in" kind="primary" size="lg" full loading={busy} onPress={verify} />
            <Button label="Send a new code" kind="ghost" onPress={send} style={{ alignSelf: "center" }} />
          </View>
        )}

        <View style={{ flex: 1 }} />
        <Txt variant="meta" style={{ textAlign: "center" }}>
          Ostracon is for adults {MIN_AGE} and over. By continuing you agree to the{" "}
          <Txt
            variant="meta"
            tone="coral"
            accessibilityRole="link"
            onPress={() => WebBrowser.openBrowserAsync(`${WEBSITE_URL}/terms-of-service`)}
          >
            Terms of Service
          </Txt>{" "}
          and{" "}
          <Txt
            variant="meta"
            tone="coral"
            accessibilityRole="link"
            onPress={() => WebBrowser.openBrowserAsync(`${WEBSITE_URL}/privacy-policy`)}
          >
            Privacy Policy
          </Txt>
          .
        </Txt>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

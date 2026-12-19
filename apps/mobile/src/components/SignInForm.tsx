import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { KeyboardScroll } from "@/components/Keyboard";
import { isEmail, requestCode, verifyCode } from "@/api/auth";
import { haptics } from "@/lib/haptics";
import { MAX_ACCOUNTS } from "@/lib/accounts";
import { MIN_AGE } from "@ostracon/shared/age";
import { CODE_LENGTH, RESEND_COOLDOWN_SECONDS, SIGN_IN, cleanCode, codeSentText } from "@ostracon/shared/account-copy";
import { useAccounts } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { FONTS, RADII } from "@/theme/tokens";
import { IconX } from "./icons";
import { Avatar, Button, Field, IconButton, Logo, Txt } from "./ui";
import { closeScreen } from "@/lib/nav";
import { openContact } from "@/lib/open";
import type { LegalDocKey } from "@ostracon/shared/legal-docs";
import { LegalSheet } from "./Legal";
import { useSwipeDown } from "./useSwipeDown";

/**
 * Sign in (SignIn.dc.html), as on the web (apps/web/src/components/auth/
 * sign-in-form.tsx): "Welcome in." (or "Add an account.") with the email,
 * then "Check your email." with the 6-digit code, which submits itself when
 * it's complete. "Use a different email" and "Resend code" (after 30
 * seconds) sit under it. No Turnstile in the app.
 */
export function SignInForm({ mode }: { mode: "first" | "add" }) {
  const c = useColors();
  const { addSession, list, current } = useAccounts();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [reading, setReading] = useState<LegalDocKey | null>(null);

  const full = mode === "add" && list.accounts.length >= MAX_ACCOUNTS;
  // Adding an account opens as a modal: Android has no swipe-down for
  // those (iOS closes them natively).
  const swipe = useSwipeDown(closeScreen, mode === "add" && Platform.OS === "android");

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function send(isResend = false) {
    setError(null);
    setNotice(null);
    if (!isEmail(email)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (list.accounts.some((a) => a.email.toLowerCase() === email.trim().toLowerCase())) {
      setError("You're already signed in to that account. Switch to it from the menu (tap the logo).");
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
    setCode("");
    setCooldown(RESEND_COOLDOWN_SECONDS);
    if (isResend) setNotice(SIGN_IN.resent);
  }

  async function verify(value: string) {
    if (busy) return;
    setError(null);
    if (value.length !== CODE_LENGTH) {
      setError("Enter the 6-digit code from the email.");
      return;
    }
    setBusy(true);
    const result = await verifyCode(email, value);
    if (!result.ok) {
      setBusy(false);
      setError(result.error);
      setCode("");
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

  const title = step === "code" ? SIGN_IN.codeTitle : mode === "add" ? SIGN_IN.addTitle : SIGN_IN.title;

  return (
    <KeyboardScroll contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 12, paddingBottom: 28, gap: 18, flexGrow: 1 }}>
      <View
        {...swipe.panHandlers}
        style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 44 }}
      >
        <Logo size={40} />
        {mode === "add" ? <IconButton icon={IconX} label="Close" onPress={() => closeScreen()} /> : null}
      </View>

      <View style={{ flex: 1, justifyContent: "center", gap: 18 }}>
        {mode === "add" && current ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderRadius: RADII.input,
              backgroundColor: c.sheet,
              borderWidth: 1,
              borderColor: c.rule,
            }}
          >
            <Avatar uri={current.avatarUrl} name={current.username ?? current.email} size={32} />
            <Txt variant="small" tone="pencil" style={{ flex: 1 }}>
              {SIGN_IN.stillSignedIn}{" "}
              <Txt variant="small" style={{ fontFamily: FONTS.sansSemibold }}>
                @{current.username ?? current.email}
              </Txt>
              . {SIGN_IN.addUpTo(MAX_ACCOUNTS)}
            </Txt>
          </View>
        ) : null}

        <Txt
          variant="display"
          accessibilityRole="header"
          style={{ fontSize: 40, lineHeight: 42, letterSpacing: -0.8 }}
        >
          {title}
        </Txt>
        <Txt variant="ui" tone="pencil" style={{ fontSize: 16, lineHeight: 25 }}>
          {step === "email" ? SIGN_IN.intro : codeSentText(email.trim())}
        </Txt>

        {full ? (
          <Txt variant="ui" tone="danger" accessibilityRole="alert">
            {SIGN_IN.full(MAX_ACCOUNTS, "phone")}
          </Txt>
        ) : step === "email" ? (
          <View style={{ gap: 14 }}>
            <Field
              label={SIGN_IN.emailLabel}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              returnKeyType="send"
              onSubmitEditing={() => send()}
              error={error}
              placeholder={SIGN_IN.emailPlaceholder}
              style={{ minHeight: 50, fontSize: 16 }}
            />
            <Button
              label={busy ? SIGN_IN.sending : SIGN_IN.send}
              kind="primary"
              size="lg"
              full
              loading={busy}
              disabled={!email.trim()}
              onPress={() => send()}
            />
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            <Field
              autoFocus
              label={SIGN_IN.codeLabel}
              value={code}
              onChangeText={(t) => {
                // Spaces and dashes from a pasted code are dropped; a full code submits.
                const clean = cleanCode(t);
                setCode(clean);
                if (clean.length === CODE_LENGTH) void verify(clean);
              }}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              maxLength={CODE_LENGTH + 6}
              placeholder={SIGN_IN.codePlaceholder}
              returnKeyType="done"
              onSubmitEditing={() => verify(code)}
              editable={!busy}
              error={error}
              style={{ minHeight: 56, fontSize: 24, letterSpacing: 9, fontFamily: FONTS.sansMedium }}
            />
            {notice && !error ? (
              <Txt variant="ui" tone="pencil" accessibilityRole="text">
                {notice}
              </Txt>
            ) : null}
            <Button
              label={busy ? SIGN_IN.verifying : SIGN_IN.continue}
              kind="coral"
              size="lg"
              full
              loading={busy}
              disabled={code.length !== CODE_LENGTH}
              onPress={() => verify(code)}
            />
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Button
                label={SIGN_IN.differentEmail}
                kind="ghost"
                size="sm"
                onPress={() => {
                  setStep("email");
                  setCode("");
                  setError(null);
                  setNotice(null);
                }}
              />
              <Button
                label={cooldown > 0 ? SIGN_IN.resendIn(cooldown) : SIGN_IN.resend}
                kind="ghost"
                size="sm"
                disabled={busy || cooldown > 0}
                onPress={() => send(true)}
              />
            </View>
            <Txt variant="small" tone="pencil">
              {SIGN_IN.spam}
            </Txt>
          </View>
        )}
      </View>

      <Txt variant="meta">
        {SIGN_IN.legal.adults(MIN_AGE)}{" "}
        <Txt variant="meta" tone="coral" accessibilityRole="link" onPress={() => setReading("terms")}>
          {SIGN_IN.legal.terms}
        </Txt>{" "}
        {SIGN_IN.legal.and}{" "}
        <Txt variant="meta" tone="coral" accessibilityRole="link" onPress={() => setReading("privacy")}>
          {SIGN_IN.legal.privacy}
        </Txt>
        .{" "}
        <Txt variant="meta" tone="coral" accessibilityRole="link" onPress={openContact}>
          {SIGN_IN.legal.trouble}
        </Txt>
      </Txt>
      <LegalSheet doc={reading} onClose={() => setReading(null)} />
    </KeyboardScroll>
  );
}

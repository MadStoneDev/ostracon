import * as Clipboard from "expo-clipboard";
import { useCallback, useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { KeyboardScroll } from "@/components/Keyboard";
import { PinPad } from "@/components/PinPad";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { Button, Field, Row, Screen, Section, Sheet, Txt } from "@/components/ui";
import { PIN_MIN, pinError } from "@/lib/pin";
import { checkPin, hasPin, removePin, setPin } from "@/lib/pin-store";
import { otherAccounts } from "@/lib/accounts";
import { useAccounts, useSession } from "@/state/accounts";
import { SIGN_OUT_EVERYWHERE, TWO_STEP, onOff, qrSvgFromDataUri } from "@ostracon/shared/account-copy";
import { useColors } from "@/theme/theme";
import { RADII, SPACE } from "@/theme/tokens";

type Enrolment = { factorId: string; qr: string | null; secret: string };

/**
 * Security: the PIN lock (this phone only, per account) and two-step
 * sign-in (F.34: set up and turned off here, the same steps as the
 * website's settings/security: a QR code and its key, then a code to turn
 * it on; a current code to turn it off).
 */
export default function Security() {
  const { current, list, signOut } = useAccounts();
  const { supabase } = useSession();
  const toast = useToast();
  const c = useColors();
  const [enabled, setEnabled] = useState(false);
  const [twoStep, setTwoStep] = useState<boolean | null>(null);
  const [twoStepMode, setTwoStepMode] = useState<null | "setup" | "off">(null);
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [twoStepBusy, setTwoStepBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [mode, setMode] = useState<null | "set" | "confirm" | "remove">(null);
  const [first, setFirst] = useState("");
  const [pin, setPinValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (current) hasPin(current.userId).then(setEnabled);
  }, [current]);

  const loadTwoStep = useCallback(() => {
    supabase.auth.mfa
      .listFactors()
      .then(({ data, error }) => {
        // Unknown isn't "off": leave the row without a value.
        if (!error && data) setTwoStep(data.totp.some((f) => f.status === "verified"));
      })
      .catch(() => {});
  }, [supabase]);

  useEffect(loadTwoStep, [loadTwoStep]);

  /** Removes authenticators that were started but never confirmed (a cancelled setup). */
  async function clearUnverified() {
    const { data } = await supabase.auth.mfa.listFactors();
    for (const f of data?.all ?? []) {
      if (f.factor_type === "totp" && f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
  }

  async function startSetup() {
    if (twoStepBusy) return;
    setTwoStepBusy(true);
    try {
      await clearUnverified();
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Ostracon Authenticator" });
      if (error || !data) {
        toast(TWO_STEP.startFailed);
        return;
      }
      setEnrolment({ factorId: data.id, qr: qrSvgFromDataUri(data.totp.qr_code), secret: data.totp.secret });
      setCode("");
      setCodeError(null);
      setTwoStepMode("setup");
    } catch {
      toast(TWO_STEP.startFailed);
    } finally {
      setTwoStepBusy(false);
    }
  }

  function closeTwoStep() {
    // Mid-check: closing now could remove the authenticator just confirmed.
    if (twoStepBusy) return;
    const pending = twoStepMode === "setup" ? enrolment : null;
    setTwoStepMode(null);
    setEnrolment(null);
    setCode("");
    setCodeError(null);
    // A cancelled setup leaves nothing half-made behind.
    if (pending) void supabase.auth.mfa.unenroll({ factorId: pending.factorId }).catch(() => {});
  }

  async function confirmSetup() {
    if (!enrolment || twoStepBusy) return;
    if (!/^\d{6}$/.test(code)) {
      setCodeError(TWO_STEP.codeNeeded);
      return;
    }
    setTwoStepBusy(true);
    setCodeError(null);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enrolment.factorId, code });
      if (error) {
        setCodeError(TWO_STEP.badCode);
        return;
      }
      setTwoStep(true);
      setEnrolment(null);
      setTwoStepMode(null);
      setCode("");
      toast(TWO_STEP.turnedOn);
    } catch {
      setCodeError("Couldn't reach Ostracon. Check your connection and try again.");
    } finally {
      setTwoStepBusy(false);
    }
  }

  async function turnOff() {
    if (twoStepBusy) return;
    if (!/^\d{6}$/.test(code)) {
      setCodeError(TWO_STEP.codeNeeded);
      return;
    }
    setTwoStepBusy(true);
    setCodeError(null);
    try {
      const { data, error: listError } = await supabase.auth.mfa.listFactors();
      if (listError || !data) {
        setCodeError(TWO_STEP.offFailed);
        return;
      }
      const factor = data.totp.find((f) => f.status === "verified");
      if (!factor) {
        setTwoStep(false);
        setTwoStepMode(null);
        return;
      }
      const verified = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
      if (verified.error) {
        setCodeError(TWO_STEP.badCode);
        return;
      }
      const { error } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
      if (error) {
        setCodeError(TWO_STEP.offFailed);
        return;
      }
      setTwoStep(false);
      setTwoStepMode(null);
      setCode("");
      toast(TWO_STEP.turnedOff);
    } catch {
      setCodeError("Couldn't reach Ostracon. Check your connection and try again.");
    } finally {
      setTwoStepBusy(false);
    }
  }

  async function copySecret() {
    if (!enrolment) return;
    await Clipboard.setStringAsync(enrolment.secret);
    toast(TWO_STEP.copied);
  }

  if (!current) return null;
  const account = current;
  const handle = account.username ? `@${account.username}` : "this account";

  function confirmSignOutEverywhere() {
    Alert.alert(SIGN_OUT_EVERYWHERE.title, SIGN_OUT_EVERYWHERE.body(handle, otherAccounts(list).length > 0, "phone"), [
      { text: "Cancel", style: "cancel" },
      {
        text: SIGN_OUT_EVERYWHERE.confirm,
        style: "destructive",
        onPress: async () => {
          setLeaving(true);
          try {
            await signOut(account.userId, { everywhere: true });
          } catch {
            setLeaving(false);
            toast(SIGN_OUT_EVERYWHERE.failed);
          }
        },
      },
    ]);
  }

  function close() {
    setMode(null);
    setFirst("");
    setPinValue("");
    setError(null);
  }

  async function next() {
    if (!current) return;
    if (mode === "set") {
      const err = pinError(pin);
      if (err) {
        setError(err);
        return;
      }
      setFirst(pin);
      setPinValue("");
      setError(null);
      setMode("confirm");
    } else if (mode === "confirm") {
      if (pin !== first) {
        setError("Those PINs don't match. Start again.");
        setMode("set");
        setPinValue("");
        return;
      }
      await setPin(current.userId, pin);
      setEnabled(true);
      close();
      toast("PIN lock is on");
    } else if (mode === "remove") {
      if (!(await checkPin(current.userId, pin))) {
        setError("That PIN isn't right.");
        setPinValue("");
        return;
      }
      await removePin(current.userId);
      setEnabled(false);
      close();
      toast("PIN lock is off");
    }
  }

  return (
    <Screen>
      <TopBar back title="Security" search={false} />
      <KeyboardScroll contentContainerStyle={{ padding: SPACE.screen, gap: 20 }}>
        <Section
          title="PIN lock"
          footer="Asks for your PIN when you open Ostracon or come back to it after 30 seconds. It's kept on this phone only, for this account."
        >
          <Row link label={enabled ? "Change PIN" : "Set a PIN"} value={onOff(enabled)} onPress={() => setMode("set")} />
          {enabled ? <Row label="Remove PIN" tone="danger" onPress={() => setMode("remove")} /> : null}
        </Section>
        <Section title={TWO_STEP.name} footer={twoStep ? TWO_STEP.on : TWO_STEP.off}>
          {twoStep ? (
            <>
              <Row label={TWO_STEP.name} value={onOff(true)} />
              <Row
                label={TWO_STEP.turnOff}
                tone="danger"
                onPress={() => {
                  setCode("");
                  setCodeError(null);
                  setTwoStepMode("off");
                }}
              />
            </>
          ) : (
            <Row
              link
              label={twoStepBusy ? "Setting up…" : TWO_STEP.turnOn}
              value={twoStep === null ? undefined : onOff(false)}
              onPress={twoStep === null || twoStepBusy ? undefined : startSetup}
            />
          )}
        </Section>
        <Section title={SIGN_OUT_EVERYWHERE.section} footer={SIGN_OUT_EVERYWHERE.footer}>
          <Row
            label={leaving ? "Signing out…" : SIGN_OUT_EVERYWHERE.label}
            detail={SIGN_OUT_EVERYWHERE.hint(handle)}
            tone="danger"
            onPress={leaving ? undefined : confirmSignOutEverywhere}
          />
        </Section>
      </KeyboardScroll>
      <Sheet
        open={mode !== null}
        onClose={close}
        title={mode === "confirm" ? "Enter it again" : mode === "remove" ? "Enter your current PIN" : "Choose a 4–6 digit PIN"}
      >
        <View style={{ padding: SPACE.screen, gap: 16, alignItems: "center" }}>
          <PinPad value={pin} onChange={setPinValue} />
          {error ? (
            <Txt variant="small" tone="danger" accessibilityRole="alert">
              {error}
            </Txt>
          ) : null}
          <Button label={mode === "remove" ? "Remove PIN" : "Next"} disabled={pin.length < PIN_MIN} onPress={next} />
        </View>
      </Sheet>
      <Sheet
        open={twoStepMode !== null}
        onClose={closeTwoStep}
        title={twoStepMode === "off" ? TWO_STEP.turnOffTitle : TWO_STEP.name}
      >
        <View style={{ padding: SPACE.screen, gap: 16 }}>
          {twoStepMode === "setup" && enrolment ? (
            <>
              <Txt variant="ui">{TWO_STEP.scan}</Txt>
              {enrolment.qr ? (
                <View
                  style={{ alignSelf: "center", padding: 12, backgroundColor: "#FFFFFF", borderRadius: RADII.card }}
                  accessible
                  accessibilityRole="image"
                  accessibilityLabel="QR code for your authenticator app"
                >
                  <SvgXml xml={enrolment.qr} width={200} height={200} />
                </View>
              ) : null}
              <View style={{ gap: 6 }}>
                <Txt variant="label">{TWO_STEP.secretLabel}</Txt>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    backgroundColor: c.sand,
                    borderRadius: RADII.input,
                    paddingLeft: 12,
                    paddingVertical: 4,
                    paddingRight: 4,
                  }}
                >
                  <Txt variant="ui" selectable style={{ flex: 1, fontVariant: ["tabular-nums"], letterSpacing: 1 }}>
                    {enrolment.secret}
                  </Txt>
                  <Button label={TWO_STEP.copySecret} kind="ghost" size="sm" onPress={copySecret} />
                </View>
              </View>
              <Field
                label="Code"
                hint={TWO_STEP.setupCode}
                value={code}
                onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, 6))}
                keyboardType="number-pad"
                maxLength={6}
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                error={codeError}
                onSubmitEditing={confirmSetup}
              />
              <Button label={TWO_STEP.confirmSetup} full loading={twoStepBusy} disabled={code.length !== 6} onPress={confirmSetup} />
              <Button label={TWO_STEP.cancelSetup} kind="ghost" onPress={closeTwoStep} />
            </>
          ) : twoStepMode === "off" ? (
            <>
              <Txt variant="ui">{TWO_STEP.turnOffCode}</Txt>
              <Field
                label="Code"
                value={code}
                onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, 6))}
                keyboardType="number-pad"
                maxLength={6}
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                error={codeError}
                onSubmitEditing={turnOff}
              />
              <Button
                label={TWO_STEP.turnOff}
                kind="danger"
                full
                loading={twoStepBusy}
                disabled={code.length !== 6}
                onPress={turnOff}
              />
            </>
          ) : null}
        </View>
      </Sheet>
    </Screen>
  );
}

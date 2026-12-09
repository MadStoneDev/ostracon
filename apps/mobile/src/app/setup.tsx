import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { TermsCheck } from "@/components/TermsCheck";
import { Button, Field, Screen, Txt } from "@/components/ui";
import { useToast } from "@/components/toast";
import { ApiError, friendlyError } from "@/api/http";
import { parseDateOfBirth, usernameError } from "@/lib/gate";
import { displayNameError, MAX_BIO, MAX_DISPLAY_NAME, setupBody, setupErrorField, type SetupErrorField } from "@/lib/profile-form";
import { MIN_AGE } from "@ostracon/shared/age";
import { useAccounts } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";

/**
 * First sign-in: username, optional display name, date of birth (21+),
 * optional bio, and the Terms: POST /api/profile/setup, which checks
 * reserved names and uniqueness, moderates the display name, records the
 * Terms and the date of birth (the web's updateProfileSetup).
 */
export default function Setup() {
  const { api, current, refresh, signOut, setLocalProfile } = useAccounts();
  const toast = useToast();
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const [bio, setBio] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<SetupErrorField, string>>>({});

  async function save() {
    if (!current) return;
    const next: typeof errors = {};
    const uErr = usernameError(username.trim());
    if (uErr) next.username = uErr;
    const nErr = displayNameError(displayName);
    if (nErr) next.displayName = nErr;
    const dob = parseDateOfBirth(day, month, year);
    if (!dob) next.dob = "Enter a real date: day, month and year.";
    if (!accepted) next.form = "Please accept the Terms of Service and Privacy Policy.";
    setErrors(next);
    if (Object.keys(next).length || !dob) return;

    setBusy(true);
    try {
      const body = setupBody({ username, displayName, dateOfBirth: dob, bio });
      const r = await api.post<{ profile: { username: string; displayName: string | null } }>("/api/profile/setup", body);
      await setLocalProfile({ username: r.profile?.username ?? body.username, displayName: r.profile?.displayName ?? body.displayName ?? null });
      await refresh();
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 409 && e.body.code === "already_set_up") {
          await refresh();
          return;
        }
        const field = setupErrorField(e.status, e.body);
        if (field === "age") {
          toast(`Ostracon is for adults ${MIN_AGE} and over.`);
          await refresh();
          return;
        }
        setErrors({ [field]: friendlyError(e) });
      } else setErrors({ form: friendlyError(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={["top", "bottom"]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: SPACE.screen, gap: 18 }} keyboardShouldPersistTaps="handled">
          <Txt variant="title" accessibilityRole="header">
            Set up your profile
          </Txt>
          <Txt variant="ui" tone="pencil">
            Pick a username. Your date of birth stays private: it's only used to check you're {MIN_AGE} or over, and
            it can't be changed later.
          </Txt>
          <Field
            label="Username"
            value={username}
            onChangeText={(t) => setUsername(t.replace(/\s/g, ""))}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={30}
            hint="3–30 letters, numbers or underscores."
            error={errors.username}
          />
          <Field
            label="Display name (optional)"
            value={displayName}
            onChangeText={(t) => setDisplayName(t.replace(/[\r\n]/g, " "))}
            maxLength={MAX_DISPLAY_NAME}
            hint="Shown next to your username. You can change it later."
            error={errors.displayName}
          />
          <View style={{ gap: 6 }}>
            <Txt variant="label">Date of birth</Txt>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Field value={day} onChangeText={setDay} placeholder="DD" keyboardType="number-pad" maxLength={2} accessibilityLabel="Day of birth" />
              </View>
              <View style={{ flex: 1 }}>
                <Field value={month} onChangeText={setMonth} placeholder="MM" keyboardType="number-pad" maxLength={2} accessibilityLabel="Month of birth" />
              </View>
              <View style={{ flex: 1.5 }}>
                <Field value={year} onChangeText={setYear} placeholder="YYYY" keyboardType="number-pad" maxLength={4} accessibilityLabel="Year of birth" />
              </View>
            </View>
            {errors.dob ? (
              <Txt variant="small" tone="danger" accessibilityRole="alert">
                {errors.dob}
              </Txt>
            ) : null}
          </View>
          <Field
            label="Bio (optional)"
            value={bio}
            onChangeText={setBio}
            multiline
            maxLength={MAX_BIO}
            style={{ minHeight: 96, textAlignVertical: "top" }}
          />
          <TermsCheck checked={accepted} onChange={setAccepted} />
          {errors.form ? (
            <Txt variant="small" tone="danger" accessibilityRole="alert">
              {errors.form}
            </Txt>
          ) : null}
          <Button label="Continue" size="lg" full loading={busy} onPress={save} />
          <Button label="Sign out" kind="ghost" onPress={() => signOut()} style={{ alignSelf: "center" }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

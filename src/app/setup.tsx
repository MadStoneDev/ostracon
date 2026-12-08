import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { TermsCheck } from "@/components/TermsCheck";
import { Button, Field, Screen, Txt } from "@/components/ui";
import { useToast } from "@/components/toast";
import { isOldEnough, parseDateOfBirth, usernameError } from "@/lib/gate";
import { PRIVACY_VERSION, TERMS_VERSION } from "@/lib/shared/legal";
import { MIN_AGE } from "@/lib/shared/age";
import { useAccounts } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";

const MAX_BIO = 500;

/**
 * First sign-in: username, date of birth (21+), optional bio, and the Terms.
 * Same writes as the web's updateProfileSetup (profiles, accept_terms(),
 * profile_private.date_of_birth, which the database accepts once and only
 * for MIN_AGE+). Display names are set on the website for now: the server
 * moderates them (docs/WEB-CHANGES-NEEDED.md #3).
 */
export default function Setup() {
  const { supabase, current, refresh, signOut, setLocalProfile } = useAccounts();
  const toast = useToast();
  const [username, setUsername] = useState("");
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const [bio, setBio] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ username?: string; dob?: string; form?: string }>({});

  async function save() {
    if (!supabase || !current) return;
    const next: typeof errors = {};
    const uErr = usernameError(username.trim());
    if (uErr) next.username = uErr;
    const dob = parseDateOfBirth(day, month, year);
    if (!dob) next.dob = "Enter a real date: day, month and year.";
    if (!accepted) next.form = "Please accept the Terms of Service and Privacy Policy.";
    setErrors(next);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      const name = username.trim();
      const { data: taken } = await supabase.from("profiles").select("id").eq("username", name).neq("id", current.userId).maybeSingle();
      if (taken) {
        setErrors({ username: "That username is taken." });
        return;
      }
      const { error: profileError } = await supabase
        .from("profiles")
        .upsert({ id: current.userId, username: name, bio: bio.trim().slice(0, MAX_BIO) || null });
      if (profileError) {
        setErrors({ form: "We couldn't save your profile. Please try again." });
        return;
      }
      const { error: termsError } = await supabase.rpc("accept_terms", {
        p_terms_version: TERMS_VERSION,
        p_privacy_version: PRIVACY_VERSION,
      });
      if (termsError) {
        setErrors({ form: "We couldn't record your acceptance of the Terms. Please try again." });
        return;
      }
      // Under 21 the database refuses this; the gate then shows the age page.
      await supabase.from("profile_private").upsert({ user_id: current.userId, date_of_birth: dob });
      await setLocalProfile({ username: name });
      if (!isOldEnough(dob)) toast(`Ostracon is for adults ${MIN_AGE} and over.`);
      await refresh();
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

import { useEffect, useState } from "react";
import { View } from "react-native";
import { KeyboardScroll } from "@/components/Keyboard";
import { TermsCheck } from "@/components/TermsCheck";
import { Button, Field, Icon, Screen, Txt } from "@/components/ui";
import { IconAlertCircle, IconCircleCheck, IconLock } from "@/components/icons";
import { useToast } from "@/components/toast";
import { ApiError, friendlyError } from "@/api/http";
import { parseDateOfBirth, usernameError } from "@/lib/gate";
import { displayNameError, MAX_BIO, MAX_DISPLAY_NAME, setupBody, setupErrorField, type SetupErrorField } from "@/lib/profile-form";
import { MIN_AGE } from "@ostracon/shared/age";
import { useAccounts } from "@/state/accounts";
import { pendingLink } from "@/state/links";
import { useColors } from "@/theme/theme";
import { SETUP } from "@ostracon/shared/account-copy";
import { usernameFormatProblem, usernameMessage, type UsernameState } from "@ostracon/shared/usernames";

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
  const c = useColors();

  // Live availability (as the web's setup form): 400ms after typing stops,
  // GET /api/check-username; older answers are dropped.
  const [remote, setRemote] = useState<{ name: string; state: UsernameState } | null>(null);
  const name = username.trim();
  const localState: UsernameState | null = !name ? "empty" : usernameFormatProblem(name) ? "invalid" : null;
  const nameState: UsernameState = localState ?? (remote?.name === name ? remote.state : "checking");
  useEffect(() => {
    if (!name || usernameFormatProblem(name)) return;
    let live = true;
    const answer = (state: UsernameState) => live && setRemote({ name, state });
    const timer = setTimeout(() => {
      api
        .get<{ available?: boolean; reason?: string }>(`/api/check-username?username=${encodeURIComponent(name)}`)
        .then((d) =>
          answer(d.available ? "available" : d.reason === "reserved" ? "reserved" : d.reason === "taken" ? "taken" : d.reason === "invalid" ? "invalid" : "error"),
        )
        .catch(() => answer("error"));
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [api, name]);
  const nameBad = nameState === "taken" || nameState === "reserved" || nameState === "invalid";
  const canSubmit = (nameState === "available" || nameState === "error") && !!parseDateOfBirth(day, month, year) && accepted && !busy;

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
      // First run (Welcome.dc.html) opens once the app's screens are up
      // (set first: the profile below can open them).
      pendingLink.set("/welcome");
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
      <KeyboardScroll contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 28, paddingBottom: 16, gap: 16 }}>
        <Txt variant="display" accessibilityRole="header" style={{ marginTop: 8 }}>
          {SETUP.title}
        </Txt>
        <Txt variant="ui" tone="pencil">
          {SETUP.intro}
        </Txt>
        <View style={{ gap: 6 }}>
          <Field
            label={SETUP.username}
            value={username}
            onChangeText={(t) => setUsername(t.replace(/\s/g, ""))}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="username"
            maxLength={30}
            error={errors.username}
          />
          {!errors.username ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }} accessibilityLiveRegion="polite">
              {nameState === "available" ? <Icon icon={IconCircleCheck} size={16} color={c.ink} /> : null}
              {nameBad ? <Icon icon={IconAlertCircle} size={16} color={c.danger} /> : null}
              <Txt variant="small" style={{ flex: 1, color: nameState === "available" ? c.ink : nameBad ? c.danger : c.pencil }}>
                {usernameMessage(nameState, name)}
              </Txt>
            </View>
          ) : null}
        </View>
        <Field
          label={`${SETUP.displayName} ${SETUP.displayNameNote(MAX_DISPLAY_NAME)}`}
          value={displayName}
          onChangeText={(t) => setDisplayName(t.replace(/[\r\n]/g, " "))}
          maxLength={MAX_DISPLAY_NAME}
          autoComplete="nickname"
          placeholder="Sal Marin"
          hint={SETUP.displayNameHint}
          error={errors.displayName}
        />
        <View style={{ gap: 6 }}>
          <Txt variant="label">{`${SETUP.dob} ${SETUP.dobNote}`}</Txt>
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
          ) : (
            <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-start" }}>
              <Icon icon={IconLock} size={14} tone="pencil" />
              <Txt variant="meta" style={{ flex: 1 }}>
                {SETUP.dobHint}
              </Txt>
            </View>
          )}
        </View>
        <View style={{ gap: 4 }}>
          <Field
            label={`${SETUP.bio} ${SETUP.bioNote}`}
            value={bio}
            onChangeText={setBio}
            multiline
            maxLength={MAX_BIO}
            placeholder={SETUP.bioPlaceholder}
            style={{ minHeight: 72, textAlignVertical: "top" }}
          />
          <Txt variant="meta" style={{ alignSelf: "flex-end" }}>
            {[...bio].length}/{MAX_BIO}
          </Txt>
        </View>
        <TermsCheck checked={accepted} onChange={setAccepted} confirmAge />
        {errors.form ? (
          <Txt variant="small" tone="danger" accessibilityRole="alert">
            {errors.form}
          </Txt>
        ) : null}
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
          <Txt variant="ui" tone="pencil">
            {SETUP.wrongEmail}
          </Txt>
          <Button label="Sign out" kind="ghost" size="sm" onPress={() => signOut()} />
        </View>
      </KeyboardScroll>
      {/* Continue stays in reach at the foot of the screen (Setup.dc.html). */}
      <View style={{ paddingHorizontal: 24, paddingTop: 12, paddingBottom: 14, borderTopWidth: 1, borderTopColor: c.rule, backgroundColor: c.sheet }}>
        <Button label={busy ? SETUP.saving : SETUP.continue} size="lg" full loading={busy} disabled={!canSubmit} onPress={save} />
      </View>
    </Screen>
  );
}

import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { ApiError, friendlyError } from "@/api/http";
import { CrisisPanel } from "@/components/CrisisPanel";
import { IconCheck, IconX } from "@/components/icons";
import { Button, Field, Icon, IconButton, Screen, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { isReportType, reasonsFor, reportBody, reportProblem, reportShowsCrisis, reportTitle } from "@/lib/report";
import { minDetailWords } from "@ostracon/shared/reports";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { RADII, SPACE } from "@/theme/tokens";
import { closeScreen } from "@/lib/nav";
import { useSwipeDown } from "@/components/useSwipeDown";

/** Report a post, comment, person, message or community (POST /api/reports). */
export default function Report() {
  const c = useColors();
  const params = useLocalSearchParams<{ type: string; targetId: string; label?: string }>();
  const { api } = useSession();
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<null | { crisis: boolean }>(null);
  // Android has no swipe-down for modal screens; iOS closes them natively.
  const swipe = useSwipeDown(closeScreen, Platform.OS === "android");

  if (!isReportType(params.type) || !params.targetId) {
    // A bad link: still a modal that closes.
    return (
      <Screen edges={["top", "bottom"]}>
        <View {...swipe.panHandlers} style={{ flexDirection: "row", paddingHorizontal: 8, height: 56 }}>
          <IconButton icon={IconX} label="Close" onPress={() => closeScreen()} />
        </View>
      </Screen>
    );
  }
  const type = params.type;
  const reasons = reasonsFor(type);
  const min = reasons && (type === "post" || type === "comment") && reason ? minDetailWords(reason) : 0;

  async function submit() {
    const problem = reportProblem(type, reason, details);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.post("/api/reports", reportBody(type, params.targetId, reason, details));
      haptics.success();
      setDone({ crisis: reportShowsCrisis(type, reason) });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setDone({ crisis: reportShowsCrisis(type, reason) });
      else setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={["top", "bottom"]}>
      <View
        {...swipe.panHandlers}
        style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, height: 56, borderBottomWidth: 1, borderBottomColor: c.rule }}
      >
        <IconButton icon={IconX} label="Close" onPress={() => closeScreen()} />
        <Txt variant="uiStrong" style={{ flex: 1, textAlign: "center" }} accessibilityRole="header">
          {reportTitle(type, params.label)}
        </Txt>
        <View style={{ width: 44 }} />
      </View>
      {done ? (
        <ScrollView contentContainerStyle={{ padding: SPACE.screen, gap: 16 }}>
          <Txt variant="title">Thanks for telling us</Txt>
          <Txt variant="body">Staff review every report, usually within 24 hours. We won't tell them who reported it.</Txt>
          {done.crisis ? <CrisisPanel context="report" /> : null}
          <Button label="Done" onPress={() => closeScreen()} />
        </ScrollView>
      ) : (
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={{ padding: SPACE.screen, gap: 14 }} keyboardShouldPersistTaps="handled">
            {reasons ? (
              <View style={{ gap: 8 }} accessibilityRole="radiogroup">
                {reasons.map((r) => {
                  const on = reason === r.value;
                  return (
                    <Pressable
                      key={r.value}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      onPress={() => {
                        haptics.selection();
                        setReason(r.value);
                      }}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 10,
                        padding: 14,
                        borderRadius: RADII.input,
                        borderWidth: 1,
                        borderColor: on ? c.coral : c.rule,
                        backgroundColor: on ? c.coralTint : c.sheet,
                      }}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Txt variant="ui">{r.label}</Txt>
                        {r.hint ? <Txt variant="meta">{r.hint}</Txt> : null}
                      </View>
                      {on ? <Icon icon={IconCheck} size={18} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <Field label="What's wrong?" value={reason} onChangeText={setReason} maxLength={300} multiline style={{ minHeight: 90, textAlignVertical: "top" }} />
            )}
            {reasons ? (
              <Field
                label={min ? `Details (at least ${min} words)` : "Details (optional)"}
                value={details}
                onChangeText={setDetails}
                multiline
                maxLength={2000}
                style={{ minHeight: 110, textAlignVertical: "top" }}
              />
            ) : null}
            {error ? (
              <Txt variant="small" tone="danger" accessibilityRole="alert">
                {error}
              </Txt>
            ) : null}
            <Button label="Send report" full size="lg" loading={busy} onPress={submit} />
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </Screen>
  );
}

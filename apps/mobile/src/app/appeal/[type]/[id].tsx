import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { appealsApi } from "@/api/appeals";
import { ApiError, friendlyError } from "@/api/http";
import { KeyboardScroll } from "@/components/Keyboard";
import { PlainHeader } from "@/components/PlainHeader";
import { useToast } from "@/components/toast";
import { Button, Card, EmptyState, ErrorNote, Field, Loading, Screen, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useSession } from "@/state/accounts";
import { useCached, viewCache } from "@/state/cache";
import { SPACE } from "@/theme/tokens";
import {
  APPEAL_MAX_LENGTH,
  APPEAL_TEXT,
  appealReasonProblem,
  appealStatusLabel,
  isAppealType,
  type AppealDetail,
} from "@ostracon/shared/appeals";

/**
 * Appeal one decision (POST /api/appeals/:type/:id, F.28), as the
 * website's /appeal/:type/:id: the decision, then a reason of 20 to 1,000
 * characters. Once per decision.
 */
export default function AppealDecisionScreen() {
  const { type, id } = useLocalSearchParams<{ type: string; id: string }>();
  const { api, userId } = useSession();
  const toast = useToast();
  const valid = isAppealType(type);
  const q = useCached<AppealDetail | null>(userId, valid ? `appeal:${type}:${id}` : null, async () => {
    try {
      return await appealsApi.get(api, type as "flag" | "report", id);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  });
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(d: AppealDetail) {
    const problem = appealReasonProblem(reason);
    if (problem) return setError(problem);
    setError(null);
    setBusy(true);
    try {
      await appealsApi.submit(api, d.type, d.id, reason.trim());
      haptics.success();
      toast(APPEAL_TEXT.submitted);
      viewCache.delete(userId, "appeals");
      q.mutate((old) => (old ? { ...old, appeal: { status: "pending", createdAt: new Date().toISOString() } } : old));
      if (router.canGoBack()) router.back();
    } catch (e) {
      setError(e instanceof ApiError && e.status === 409 ? APPEAL_TEXT.duplicate : friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const d = valid ? q.data : null;
  const length = reason.trim().length;
  return (
    <Screen edges={["top", "bottom"]}>
      <PlainHeader title={APPEAL_TEXT.submitTitle} fallback="/appeal" />
      {d === undefined ? (
        q.error ? (
          <ErrorNote message={friendlyError(q.error)} onRetry={() => q.refresh()} />
        ) : (
          <Loading />
        )
      ) : d === null ? (
        <EmptyState title="This decision isn't available" body="It may not be yours, or it can't be appealed." />
      ) : (
        <KeyboardScroll contentContainerStyle={{ padding: SPACE.screen, gap: 16, paddingBottom: 48 }}>
          <Card style={{ gap: 6 }}>
            <Txt variant="label">{APPEAL_TEXT.decisionHeading}</Txt>
            <Txt variant="meta">{d.context}</Txt>
            <Txt variant="ui">{d.decision}</Txt>
            {d.resolvedAt ? <Txt variant="meta">{new Date(d.resolvedAt).toLocaleString()}</Txt> : null}
          </Card>
          {d.appeal ? (
            <Card style={{ gap: 4 }}>
              <Txt variant="uiStrong">{APPEAL_TEXT.already}</Txt>
              <Txt variant="ui" tone="pencil">
                {appealStatusLabel(d.appeal.status)}
                {d.appeal.createdAt ? ` · ${new Date(d.appeal.createdAt).toLocaleDateString()}` : ""}
              </Txt>
            </Card>
          ) : (
            <View style={{ gap: 12 }}>
              <Field
                label={APPEAL_TEXT.reasonLabel}
                placeholder={APPEAL_TEXT.reasonPlaceholder}
                value={reason}
                onChangeText={setReason}
                maxLength={APPEAL_MAX_LENGTH}
                multiline
                style={{ minHeight: 160, textAlignVertical: "top" }}
                hint={APPEAL_TEXT.counter(length)}
              />
              {error ? <ErrorNote message={error} /> : null}
              <Button label={APPEAL_TEXT.submit} size="lg" full loading={busy} disabled={!!appealReasonProblem(reason)} onPress={() => submit(d)} />
            </View>
          )}
        </KeyboardScroll>
      )}
    </Screen>
  );
}

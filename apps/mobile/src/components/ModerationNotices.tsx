import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState, View } from "react-native";
import { useToast } from "@/components/toast";
import { LegalSheet } from "@/components/Legal";
import { Button, Icon, Sheet, Txt } from "@/components/ui";
import { IconAlertTriangle } from "@/components/icons";
import { friendlyError } from "@/api/http";
import { useSession } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";

type Warning = {
  id: string;
  reason: string | null;
  rule: string | null;
  note: string | null;
  created_at: string;
  communities: { display_name: string | null; name: string | null } | { display_name: string | null; name: string | null }[] | null;
};

type AgeWarning = { reason: string | null; issued_at: string | null };

/**
 * The website's two banners over every signed-in page (F.34 parity;
 * apps/web/src/components/moderation-warning-banner.tsx and
 * age-warning-banner.tsx), as a sheet: the latest moderator warning not yet
 * acknowledged (the rule, the community, the note; "I understand" calls
 * POST /api/warnings/:id/acknowledge), and an open age check (Contact
 * support). Read with the user's token (row-level security: their own
 * rows). Closing without acknowledging hides it until the app next comes
 * to the front.
 */
export function ModerationNotices() {
  const { supabase, api, userId } = useSession();
  const toast = useToast();
  const [warning, setWarning] = useState<Warning | null>(null);
  const [ageWarning, setAgeWarning] = useState<AgeWarning | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rules, setRules] = useState(false);

  const load = useCallback(async () => {
    const [w, a] = await Promise.all([
      supabase
        .from("user_warnings")
        .select("id, reason, rule, note, created_at, communities:community_id (display_name, name)")
        .eq("user_id", userId)
        .is("acknowledged_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("age_verification_warnings")
        .select("reason, issued_at")
        .eq("user_id", userId)
        .is("resolved_at", null)
        .maybeSingle(),
    ]);
    setWarning((w.data as Warning | null) ?? null);
    setAgeWarning((a.data as AgeWarning | null) ?? null);
  }, [supabase, userId]);

  useEffect(() => {
    void load().catch(() => {});
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      setDismissed(false);
      void load().catch(() => {});
    });
    return () => sub.remove();
  }, [load]);

  async function acknowledge() {
    if (!warning || busy) return;
    setBusy(true);
    try {
      await api.post(`/api/warnings/${warning.id}/acknowledge`);
      setWarning(null);
      void load().catch(() => {});
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const open = !dismissed && (!!warning || !!ageWarning);
  const community = warning ? (Array.isArray(warning.communities) ? warning.communities[0] : warning.communities) : null;
  const communityName = community?.display_name || community?.name || null;
  const issued = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString() : null);

  return (
    <Sheet open={open} onClose={() => setDismissed(true)}>
      <View style={{ padding: SPACE.screen, gap: 14 }} accessibilityRole="alert">
        {warning ? (
          <>
            <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
              <Icon icon={IconAlertTriangle} size={22} tone="coral" />
              <Txt variant="title" accessibilityRole="header" style={{ flex: 1 }}>
                You've received a warning from the moderators
              </Txt>
            </View>
            <Txt variant="ui">
              Rule broken: <Txt variant="uiStrong">{warning.rule ?? warning.reason}</Txt>
              {communityName ? ` (rules of ${communityName})` : " (Ostracon rules)"}
            </Txt>
            {warning.note ? <Txt variant="ui">Moderator's note: {warning.note}</Txt> : null}
            <Txt variant="meta">Issued {issued(warning.created_at)}. Repeated warnings can lead to a suspension.</Txt>
            <Button label="I understand" full loading={busy} onPress={acknowledge} />
            <Button label="Read the rules" kind="ghost" onPress={() => setRules(true)} />
          </>
        ) : ageWarning ? (
          <>
            <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
              <Icon icon={IconAlertTriangle} size={22} tone="coral" />
              <Txt variant="title" accessibilityRole="header" style={{ flex: 1 }}>
                Age verification required
              </Txt>
            </View>
            <Txt variant="ui">
              A moderator flagged your account as possibly being under 21.
              {ageWarning.reason ? ` Reason: ${ageWarning.reason}.` : ""} Reply from your signup email with ID to confirm your
              age. Unresolved warnings after review may lead to suspension.
            </Txt>
            {ageWarning.issued_at ? <Txt variant="meta">Issued {issued(ageWarning.issued_at)}</Txt> : null}
            <Button
              label="Contact support"
              full
              onPress={() => {
                setDismissed(true);
                router.push({ pathname: "/support", params: { reason: "age" } });
              }}
            />
            <Button label="Not now" kind="ghost" onPress={() => setDismissed(true)} />
          </>
        ) : null}
      </View>
      {/* Inside the sheet, so iOS shows it over it. */}
      <LegalSheet doc={rules ? "terms" : null} onClose={() => setRules(false)} />
    </Sheet>
  );
}

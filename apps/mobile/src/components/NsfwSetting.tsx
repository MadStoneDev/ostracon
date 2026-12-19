import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { friendlyError } from "@/api/http";
import { useToast } from "@/components/toast";
import { Button, Row, Sheet, ToggleRow, Txt } from "@/components/ui";
import { WebOnlyRow } from "@/components/WebOnly";
import { nsfwControl } from "@/lib/settings";
import { useAccounts, useSession } from "@/state/accounts";
import { useAppConfig } from "@/state/app-config";
import { forgetLists } from "@/state/cache";
import { SPACE } from "@/theme/tokens";
import { SETTINGS, onOff } from "@ostracon/shared/account-copy";

/**
 * "Show NSFW posts" (F.37), with the website's rules: it needs a date of
 * birth of 21 or over, which the server checks again (PUT /api/me/nsfw).
 * Turning it on asks first; turning it off doesn't.
 */
export function NsfwSetting({ showNsfw }: { showNsfw: boolean }) {
  const { api, userId, privateProfile } = useSession();
  const { refresh } = useAccounts();
  const { adultContent, webOnlySettings } = useAppConfig();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const copy = SETTINGS.nsfw;

  async function save(on: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      await api.put("/api/me/nsfw", { showNsfw: on });
      await refresh().catch(() => {});
      // Lists loaded under the old setting go, so nothing lingers or is missing.
      forgetLists(userId);
      setAsking(false);
    } catch (e) {
      setAsking(false);
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  switch (nsfwControl({ adultContent, webOnly: webOnlySettings.includes("nsfw"), showNsfw, dateOfBirth: privateProfile?.date_of_birth })) {
    case "hidden":
      return null;
    case "website":
      return <WebOnlyRow setting="nsfw" label={copy.label} value={onOff(showNsfw)} />;
    case "needs-dob":
      return <Row link label={copy.label} detail={copy.hintNeedsDob} value={onOff(false)} onPress={() => router.push("/settings/profile")} />;
    case "switch":
      return (
        <>
          <ToggleRow
            label={copy.label}
            detail={copy.hint}
            value={showNsfw}
            disabled={busy}
            onChange={(on) => (on ? setAsking(true) : void save(false))}
          />
          <Sheet open={asking} onClose={() => setAsking(false)} title={copy.confirmTitle}>
            <View style={{ paddingHorizontal: SPACE.screen, paddingBottom: 8, gap: 14 }}>
              <Txt variant="ui">{copy.confirmBody}</Txt>
              <Button label={copy.confirm} size="lg" full loading={busy} onPress={() => void save(true)} />
              <Button label={copy.cancel} kind="ghost" onPress={() => setAsking(false)} style={{ alignSelf: "center" }} />
            </View>
          </Sheet>
        </>
      );
  }
}

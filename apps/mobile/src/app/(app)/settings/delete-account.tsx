import { useState } from "react";
import {  } from "react-native";
import { KeyboardScroll } from "@/components/Keyboard";
import { ApiError, friendlyError } from "@/api/http";
import { TopBar } from "@/components/TopBar";
import { Button, Card, ErrorNote, Field, Screen, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useAccounts, useSession } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";
import { DELETE_ACCOUNT } from "@ostracon/shared/account-copy";

/**
 * Delete the account from the app (App Store 5.1.1(v)): POST
 * /api/account/delete with the username typed to confirm. A copy of the
 * data first: GET /api/account/export?format=email mails a download link.
 */
export default function DeleteAccount() {
  const { api, account } = useSession();
  const { signOut } = useAccounts();
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<string | null>(null);
  const matches = confirm.trim().replace(/^@/, "") === account.username;

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api.post("/api/account/delete", { confirm: account.username });
      haptics.success();
      await signOut(account.userId);
    } catch (e) {
      const owned = e instanceof ApiError && e.status === 409 && Array.isArray(e.body.communities) ? (e.body.communities as unknown[]).filter((x) => typeof x === "string") : [];
      setError(owned.length ? `${friendlyError(e)} (${owned.join(", ")})` : friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function emailExport() {
    setExporting(true);
    setError(null);
    try {
      const r = await api.get<{ emailed: boolean; expiresAt?: string }>("/api/account/export?format=email");
      haptics.success();
      const until = r.expiresAt ? new Date(r.expiresAt).toLocaleDateString() : null;
      setExported(until ? `Sent. Check your email: the link works until ${until}.` : "Sent. Check your email for the download link.");
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setExporting(false);
    }
  }

  return (
    <Screen>
      <TopBar back title={DELETE_ACCOUNT.row} search={false} />
      <KeyboardScroll contentContainerStyle={{ padding: SPACE.screen, gap: 16 }}>
        <Card style={{ gap: 8 }}>
          <Txt variant="heading" accessibilityRole="header">
            {DELETE_ACCOUNT.title}
          </Txt>
          <Txt variant="bodySmall">
            {DELETE_ACCOUNT.body(account.username ?? "")} {DELETE_ACCOUNT.communities}
          </Txt>
          <Txt variant="bodySmall">Want a copy of your data first? We'll email you a download link (it works for 7 days).</Txt>
          {exported ? <Txt variant="meta">{exported}</Txt> : <Button label="Email me my data" kind="ghost" loading={exporting} onPress={emailExport} />}
        </Card>
        <Field label={DELETE_ACCOUNT.confirmLabel(account.username ?? "")} value={confirm} onChangeText={setConfirm} autoCapitalize="none" autoCorrect={false} />
        {error ? <ErrorNote message={error} /> : null}
        <Button label={DELETE_ACCOUNT.button} accessibilityLabel={`${DELETE_ACCOUNT.button}: @${account.username}`} kind="danger" size="lg" disabled={!matches} loading={busy} onPress={remove} />
        <Txt variant="meta">Other accounts signed in on this phone aren't affected.</Txt>
      </KeyboardScroll>
    </Screen>
  );
}

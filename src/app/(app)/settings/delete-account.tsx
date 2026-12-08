import { useState } from "react";
import { ScrollView } from "react-native";
import { ApiError, friendlyError } from "@/api/http";
import { TopBar } from "@/components/TopBar";
import { Button, Card, ErrorNote, Field, Screen, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { openWebsite } from "@/lib/open";
import { useAccounts, useSession } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";

/**
 * Delete the account from the app (App Store 5.1.1(v)): POST
 * /api/account/delete with the username typed to confirm. Needs Bearer on
 * that route (web change #2); until then it offers the website.
 */
export default function DeleteAccount() {
  const { api, account } = useSession();
  const { signOut } = useAccounts();
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsWeb, setNeedsWeb] = useState(false);
  const matches = confirm.trim().replace(/^@/, "") === account.username;

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api.post("/api/account/delete", { confirm: account.username });
      haptics.success();
      await signOut(account.userId);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 404)) setNeedsWeb(true);
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <TopBar back title="Delete my account" search={false} />
      <ScrollView contentContainerStyle={{ padding: SPACE.screen, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Card style={{ gap: 8 }}>
          <Txt variant="heading">This can't be undone</Txt>
          <Txt variant="bodySmall">
            Deleting @{account.username} removes your profile, posts, stories, comments and reactions, and signs you out everywhere. Messages you sent show as
            from a deleted account. If you own a community, hand it over or delete it first.
          </Txt>
          <Txt variant="bodySmall">Want a copy of your data first? Download it on the website.</Txt>
          <Button label="Download my data" kind="ghost" onPress={() => openWebsite("/settings")} />
        </Card>
        <Field label={`Type ${account.username} to confirm`} value={confirm} onChangeText={setConfirm} autoCapitalize="none" autoCorrect={false} />
        {error ? <ErrorNote message={error} /> : null}
        <Button label={`Delete @${account.username}`} kind="danger" size="lg" disabled={!matches} loading={busy} onPress={remove} />
        {needsWeb ? <Button label="Delete it on the website instead" kind="secondary" onPress={() => openWebsite("/settings")} /> : null}
        <Txt variant="meta">Other accounts signed in on this phone aren't affected.</Txt>
      </ScrollView>
    </Screen>
  );
}

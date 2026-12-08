import { SettingsPage, SettingsPageHeader } from "@/components/settings/settings-ui";
import SignedInAccounts from "@/components/settings/signed-in-accounts";
import { MAX_ACCOUNTS } from "@/lib/accounts/vault";

export const metadata = { title: "Signed-in accounts | Ostracon" };

/**
 * Signed-in accounts: every account on this browser (up to five), switch,
 * add another, sign out of the current one or of all of them.
 */
export default function AccountsSettingsPage() {
  return (
    <SettingsPage>
      <SettingsPageHeader
        title="Signed-in accounts"
        description={`Stay signed in to up to ${MAX_ACCOUNTS} accounts on this browser and switch from your avatar. Each account's sign-in is kept separately and can't be read by the page.`}
      />
      <SignedInAccounts />
    </SettingsPage>
  );
}

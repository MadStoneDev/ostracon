import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { isPinEnabled } from "@/utils/redis/pin-lock";
import TwoFactorSetup from "./two-factor-setup";
import PinLockSetting from "@/components/settings/pin-lock-setting";
import { SettingsPage, SettingsPageHeader } from "@/components/settings/settings-ui";

export const metadata = {
  title: "Security Settings | Ostracon",
};

export default async function SecuritySettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const { data: factors } = await supabase.auth.mfa.listFactors();
  const totpFactor = factors?.totp?.[0];
  const isMfaEnabled = totpFactor?.status === "verified";

  return (
    <SettingsPage>
      <SettingsPageHeader title="Security" description="Two-factor sign-in and the app lock PIN." />
      <TwoFactorSetup isMfaEnabled={isMfaEnabled} factorId={totpFactor?.id} />
      <PinLockSetting initialHasPin={isPinEnabled(user)} />
    </SettingsPage>
  );
}

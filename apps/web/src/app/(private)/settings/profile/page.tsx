import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import DisplayNameSetting from "@/components/profile/display-name-setting";
import DateOfBirthSetting from "@/components/settings/date-of-birth-setting";
import { SettingsPage, SettingsPageHeader, SettingsSection, SettingsLinkRow } from "@/components/settings/settings-ui";

export const metadata = { title: "Display name & profile | Ostracon" };

export default async function ProfileSettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");
  const { data: profile } = await supabase.from("profiles").select("username, display_name").eq("id", user.id).single();
  const username = profile?.username ?? "";

  return (
    <SettingsPage>
      <SettingsPageHeader title="Display name & profile" />
      <section className="flex flex-col gap-4 rounded-card border border-rule bg-sheet p-4">
        {username && <DisplayNameSetting username={username} initial={(profile?.display_name as string | null) ?? null} />}
        <DateOfBirthSetting />
      </section>
      <SettingsSection title="Profile">
        <SettingsLinkRow label="Edit profile" hint="Photo, cover and bio." href="/profile/edit" />
        {username && <SettingsLinkRow label="View my profile" value={`@${username}`} href={`/profile/${username}`} />}
      </SettingsSection>
      <p className="mx-1 text-ui-xs text-pencil">
        Your username can&apos;t be changed here. <Link href="/support" className="underline underline-offset-2 hover:text-ink">Contact support</Link> if you need to.
      </p>
    </SettingsPage>
  );
}

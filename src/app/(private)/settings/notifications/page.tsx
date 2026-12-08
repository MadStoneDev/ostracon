import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import NotificationSettings from "@/components/settings/notification-settings";
import { SettingsPage, SettingsPageHeader } from "@/components/settings/settings-ui";

export const metadata = { title: "Notification settings | Ostracon" };

export default async function NotificationSettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");
  const { data: profile } = await supabase.from("profiles").select("is_admin, is_moderator").eq("id", user.id).single();

  return (
    <SettingsPage>
      <SettingsPageHeader title="Notifications" />
      <NotificationSettings isStaff={!!(profile?.is_admin || profile?.is_moderator)} />
    </SettingsPage>
  );
}

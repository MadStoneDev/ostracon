import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import MutedWordsSettings from "@/components/settings/muted-words-settings";
import { SettingsPage, SettingsPageHeader } from "@/components/settings/settings-ui";
import { listMutedWords } from "@/lib/server/muted-words";
import { MUTED_WORDS_INTRO } from "@ostracon/shared/muted-words";

export const metadata = { title: "Muted words | Ostracon" };

/** Settings › Muted words (MutedWords.dc.html). */
export default async function MutedWordsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const words = await listMutedWords(supabase, user.id).catch(() => null);

  return (
    <SettingsPage>
      <SettingsPageHeader title="Muted words" description={MUTED_WORDS_INTRO} />
      <MutedWordsSettings initial={words} />
    </SettingsPage>
  );
}

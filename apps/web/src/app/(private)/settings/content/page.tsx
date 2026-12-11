import ContentFiltersSettings from "@/components/settings/content-filters-settings";
import { SettingsPage, SettingsPageHeader } from "@/components/settings/settings-ui";
import { TAG_FILTERS } from "@ostracon/shared/tag-filters";
import { SETTINGS } from "@ostracon/shared/account-copy";

export const metadata = { title: "Blocked & muted tags | Ostracon" };

export default function ContentSettingsPage() {
  return (
    <SettingsPage>
      <SettingsPageHeader
        title={SETTINGS.tags}
        description={TAG_FILTERS.intro}
      />
      <ContentFiltersSettings />
    </SettingsPage>
  );
}

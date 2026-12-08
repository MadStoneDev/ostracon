import ContentFiltersSettings from "@/components/settings/content-filters-settings";
import { SettingsPage, SettingsPageHeader } from "@/components/settings/settings-ui";

export const metadata = { title: "Blocked & muted tags | Ostracon" };

export default function ContentSettingsPage() {
  return (
    <SettingsPage>
      <SettingsPageHeader
        title="Blocked & muted tags"
        description="Show a tag, collapse posts with it behind a tap, or hide them everywhere, search included."
      />
      <ContentFiltersSettings />
    </SettingsPage>
  );
}

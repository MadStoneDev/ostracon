"use client";

import ContentTagFilters from "@/components/profile/content-tag-filters";
import { SaveStatus } from "@/components/settings/settings-ui";
import { useUserSettings } from "@/components/settings/use-user-settings";

export default function ContentFiltersSettings() {
  const { settings, loadError, status, update } = useUserSettings();
  if (!settings) return <p className="text-ui text-pencil">{loadError ? "Couldn't load your settings." : "Loading…"}</p>;
  return (
    <>
      <ContentTagFilters
        blocklist={settings.content_tag_blocklist ?? []}
        mutelist={settings.content_tag_mutelist ?? []}
        onChange={(blocklist, mutelist) => update({ content_tag_blocklist: blocklist, content_tag_mutelist: mutelist })}
      />
      <SaveStatus status={status} />
    </>
  );
}

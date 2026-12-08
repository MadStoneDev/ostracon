import { useMemo } from "react";
import { viewerSettingsFrom, type ViewerSettings } from "@/lib/post-view";
import { useAccounts } from "@/state/accounts";

/** The current account's reading settings (CW expand, NSFW blur). */
export function useViewerSettings(): ViewerSettings {
  const { privateProfile } = useAccounts();
  return useMemo(() => viewerSettingsFrom(privateProfile?.settings), [privateProfile]);
}

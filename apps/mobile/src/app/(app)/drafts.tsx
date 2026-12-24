import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { DraftsList } from "@/components/DraftsList";
import { TopBar } from "@/components/TopBar";
import { Screen } from "@/components/ui";

/**
 * Your drafts (GET /api/me/drafts), the same as the website's
 * /profile/drafts (F.39: no longer a profile tab). Opened from the drawer
 * (under Saved) and Write's header. Quietly reloads when you come back to it.
 */
export default function Drafts() {
  const [focusCount, setFocusCount] = useState(0);
  useFocusEffect(
    useCallback(() => {
      setFocusCount((n) => n + 1);
    }, []),
  );
  return (
    <Screen>
      <TopBar back title="Drafts" search={false} />
      <DraftsList reloadKey={focusCount} />
    </Screen>
  );
}

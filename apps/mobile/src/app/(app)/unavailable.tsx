import { TopBar } from "@/components/TopBar";
import { Button, EmptyState, Screen } from "@/components/ui";
import { goToTab } from "@/lib/nav";

/** A link to a page the app has no screen for (src/lib/routes.ts): never the website (F.37). */
export default function Unavailable() {
  return (
    <Screen>
      <TopBar back title="Not available" search={false} />
      <EmptyState
        title="This page isn't in the app"
        body="The link goes to something the app doesn't have."
        action={<Button label="Go to your feed" kind="secondary" onPress={() => goToTab("/")} />}
      />
    </Screen>
  );
}

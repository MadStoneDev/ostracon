import { EmptyState, Screen } from "@/components/ui";
import { TopBar } from "@/components/TopBar";

export default function Placeholder() {
  return (
    <Screen>
      <TopBar />
      <EmptyState title="Coming in the next step" />
    </Screen>
  );
}

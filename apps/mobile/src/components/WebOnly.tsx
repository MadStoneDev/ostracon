import type { ComponentType } from "react";
import { TopBar } from "@/components/TopBar";
import { Button, EmptyState, Row, Screen } from "@/components/ui";
import { openWebOnlySetting } from "@/lib/open";
import { useWebOnly } from "@/state/app-config";
import { WEB_ONLY_LINE, type WebOnlySetting } from "@ostracon/shared/app-config";

/** A setting the server marks as web only (src/state/app-config.ts): the line under its label, and a tap opens the website's page. */
export function WebOnlyRow({ setting, label, value }: { setting: WebOnlySetting; label: string; value?: string }) {
  return (
    <Row link label={label} value={value} detail={WEB_ONLY_LINE} onPress={() => openWebOnlySetting(setting)} accessibilityHint="Opens the website" />
  );
}

/**
 * A settings page that can be web only. Its row in Settings already opens
 * the website then; this covers every other way to the page (the pencil on
 * your profile, a link).
 */
export function webOnly<P extends object>(setting: WebOnlySetting, title: string, Page: ComponentType<P>) {
  return function WebOnlyPage(props: P) {
    if (!useWebOnly(setting)) return <Page {...props} />;
    return (
      <Screen>
        <TopBar back title={title} search={false} />
        <EmptyState title={WEB_ONLY_LINE} action={<Button label="Open the website" kind="secondary" onPress={() => openWebOnlySetting(setting)} />} />
      </Screen>
    );
  };
}

import { router } from "expo-router";
import { useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { friendlyError } from "@/api/http";
import { CrisisPanel } from "@/components/CrisisPanel";
import {
  IconBan,
  IconBell,
  IconDownload,
  IconExternalLink,
  IconEyeOff,
  IconHash,
  IconLock,
  IconMail,
  IconUser,
  IconTrash,
  IconUsers,
} from "@/components/icons";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { Row, Screen, Section, Segmented, ToggleRow, Txt } from "@/components/ui";
import { APP_VERSION } from "@/config";
import { saveLabel, useSettings } from "@/hooks/useSettings";
import { openWebsite } from "@/lib/open";
import { nsfwRow, WHO_CAN_MESSAGE } from "@/lib/settings";
import { SUPPORT_EMAIL } from "@ostracon/shared/legal";
import { useSession } from "@/state/accounts";
import { useTheme, type Appearance } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";

/** Settings: the help card first (DESIGN.md), then the sections. */
export default function Settings() {
  const { appearance, setAppearance } = useTheme();
  const { settings, status, update, showNsfw } = useSettings();
  const nsfw = nsfwRow(showNsfw);
  const { api } = useSession();
  const toast = useToast();
  const [exporting, setExporting] = useState(false);

  /** GET /api/account/export?format=email: a signed link, valid 7 days, to the account's email. */
  async function emailExport() {
    if (exporting) return;
    setExporting(true);
    try {
      await api.get("/api/account/export?format=email");
      toast("Sent. Check your email for the download link (it works for 7 days).");
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setExporting(false);
    }
  }

  return (
    <Screen>
      <TopBar back title="Settings" search={false} />
      <ScrollView contentContainerStyle={{ padding: SPACE.screen, gap: 20, paddingBottom: 48 }}>
        <CrisisPanel context="help" />

        <Section title="Appearance">
          <View style={{ padding: 12 }}>
            <Segmented<Appearance>
              options={[
                { value: "system", label: "Match phone" },
                { value: "day", label: "Day" },
                { value: "night", label: "Night" },
              ]}
              value={appearance}
              onChange={(a) => {
                setAppearance(a);
              }}
            />
          </View>
        </Section>

        <Section title="Privacy & content" footer={saveLabel(status)}>
          <View style={{ padding: 12, gap: 8 }}>
            <Txt variant="uiStrong">Who can message me</Txt>
            <Segmented
              options={WHO_CAN_MESSAGE}
              value={settings.allow_messages}
              onChange={(v) => {
                update({ allow_messages: v });
              }}
            />
          </View>
          <Row icon={IconEyeOff} label="Show NSFW posts" detail={`${nsfw.value} · ${nsfw.hint}`} onPress={() => openWebsite("/settings")} accessibilityHint="Opens the website" />
          {showNsfw ? (
            <ToggleRow label="Blur NSFW posts until tapped" value={settings.blur_sensitive_content} onChange={(v) => update({ blur_sensitive_content: v })} />
          ) : null}
          <ToggleRow
            label="Open content warnings automatically"
            detail="Posts with a CW start expanded."
            value={settings.expand_content_warnings}
            onChange={(v) => update({ expand_content_warnings: v })}
          />
          <ToggleRow label="Make my profile private" value={settings.make_profile_private} onChange={(v) => update({ make_profile_private: v })} />
          <Row icon={IconHash} label="Blocked & muted tags" onPress={() => router.push("/settings/tags")} />
          <Row icon={IconBan} label="Blocked & muted people" onPress={() => router.push("/settings/people")} />
        </Section>

        <Section title="Account">
          <Row icon={IconBell} label="Notifications" onPress={() => router.push("/settings/notifications")} />
          <Row icon={IconLock} label="Security" detail="PIN lock and two-step sign-in" onPress={() => router.push("/settings/security")} />
          <Row icon={IconUsers} label="Signed-in accounts" onPress={() => router.push("/settings/accounts")} />
          <Row icon={IconUser} label="Display name and profile" onPress={() => router.push("/settings/profile")} />
        </Section>

        <Section title="Your data">
          <Row
            icon={IconDownload}
            label="Download my data"
            detail={exporting ? "Sending…" : "We'll email you a download link"}
            onPress={emailExport}
          />
          <Row icon={IconTrash} label="Delete my account" tone="danger" onPress={() => router.push("/settings/delete-account")} />
        </Section>

        <Section title="About">
          <Row icon={IconExternalLink} label="Terms of service" onPress={() => openWebsite("/terms-of-service")} />
          <Row icon={IconExternalLink} label="Privacy policy" onPress={() => openWebsite("/privacy-policy")} />
          <Row icon={IconExternalLink} label="Help and support" onPress={() => openWebsite("/support")} />
          <Row icon={IconMail} label="Contact us" detail={SUPPORT_EMAIL} onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} />
        </Section>

        <Txt variant="meta" style={{ textAlign: "center" }}>
          Ostracon {APP_VERSION}
        </Txt>
      </ScrollView>
    </Screen>
  );
}

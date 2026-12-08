import { router } from "expo-router";
import { Linking, ScrollView, View } from "react-native";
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
  IconWorld,
  IconTrash,
  IconUsers,
} from "@/components/icons";
import { TopBar } from "@/components/TopBar";
import { Row, Screen, Section, Segmented, ToggleRow, Txt } from "@/components/ui";
import { APP_VERSION } from "@/config";
import { saveLabel, useSettings } from "@/hooks/useSettings";
import { openWebsite } from "@/lib/open";
import { nsfwRow, WHO_CAN_MESSAGE } from "@/lib/settings";
import { SUPPORT_EMAIL } from "@/lib/shared/legal";
import { useTheme, type Appearance } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";

/** Settings: the help card first (DESIGN.md), then the sections. */
export default function Settings() {
  const { appearance, setAppearance } = useTheme();
  const { settings, status, update, showNsfw } = useSettings();
  const nsfw = nsfwRow(showNsfw);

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
          <Row icon={IconWorld} label="Display name and profile" detail="On the website" onPress={() => openWebsite("/settings/profile")} />
        </Section>

        <Section title="Your data">
          <Row icon={IconDownload} label="Download my data" detail="On the website" onPress={() => openWebsite("/settings")} />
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

import { router, useFocusEffect } from "expo-router";
import { APPEAL_TEXT } from "@ostracon/shared/appeals";
import { useCallback, useState } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { friendlyError } from "@/api/http";
import {
  IconCheck,
  IconExternalLink,
  IconHeart,
  IconHelpCircle,
  IconMail,
  IconMoon,
  IconSun,
  IconSunMoon,
} from "@/components/icons";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { Icon, Row, Screen, Section, Segmented, Sheet, ToggleRow, Txt } from "@/components/ui";
import { APP_VERSION } from "@/config";
import { saveLabel, useSettings } from "@/hooks/useSettings";
import { openWebsite } from "@/lib/open";
import { hasPin } from "@/lib/pin-store";
import { nsfwRow, WHO_CAN_MESSAGE } from "@/lib/settings";
import { SETTINGS, onOff, signOutLabel, whoCanMessageLabel } from "@ostracon/shared/account-copy";
import { SHOW_REACTED_COPY } from "@ostracon/shared/profile-tabs";
import { personName } from "@ostracon/shared/display-name";
import { SUPPORT_EMAIL } from "@ostracon/shared/legal";
import { useAccounts, useSession } from "@/state/accounts";
import { useColors, useTheme, type Appearance } from "@/theme/theme";
import { RADII, SPACE } from "@/theme/tokens";

/**
 * Settings (Settings.dc.html): the help card first, then Appearance,
 * Privacy & content, Account and Your data, as on the web
 * (apps/web/src/components/settings/settings-home.tsx). Switches save as you
 * flip them; rows with › open a page. Ostracon+ isn't named in the app.
 */
export default function Settings() {
  const c = useColors();
  const { appearance, setAppearance } = useTheme();
  const { settings, status, update, showNsfw } = useSettings();
  const nsfw = nsfwRow(showNsfw);
  const { api, supabase, userId, account, profile } = useSession();
  const { list, signOut } = useAccounts();
  const toast = useToast();
  const [exporting, setExporting] = useState(false);
  const [whoOpen, setWhoOpen] = useState(false);
  const [peopleCount, setPeopleCount] = useState<number | null>(null);
  const [securityOn, setSecurityOn] = useState<boolean | null>(null);

  // The counts and On/Off the rows show; read again on each visit.
  useFocusEffect(
    useCallback(() => {
      let live = true;
      Promise.all([
        supabase.from("blocked_users").select("blocked_id", { count: "exact", head: true }).eq("blocker_id", userId),
        supabase.from("muted_users").select("muted_id", { count: "exact", head: true }).eq("muter_id", userId),
      ])
        .then(([b, m]) => live && setPeopleCount((b.count ?? 0) + (m.count ?? 0)))
        .catch(() => {});
      Promise.all([hasPin(userId), supabase.auth.mfa.listFactors()])
        .then(([pin, factors]) => live && setSecurityOn(pin || !!factors.data?.totp?.some((f) => f.status === "verified")))
        .catch(() => {});
      return () => {
        live = false;
      };
    }, [supabase, userId]),
  );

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

  const tagCount = settings.content_tag_blocklist.length + settings.content_tag_mutelist.length;
  const accountCount = list.accounts.length;
  const username = account.username ?? "";

  return (
    <Screen>
      <TopBar back title={SETTINGS.title} search={false} />
      <ScrollView contentContainerStyle={{ padding: SPACE.screen, gap: 18, paddingBottom: 48 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${SETTINGS.help.title} ${SETTINGS.help.detail}`}
          onPress={() => router.push("/help")}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingHorizontal: 16,
            paddingVertical: 14,
            borderRadius: RADII.card,
            backgroundColor: c.coralTint,
            borderWidth: 1,
            borderColor: c.coral,
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <Icon icon={IconHeart} size={22} tone="coral" />
          <View style={{ flex: 1 }}>
            <Txt variant="uiStrong" style={{ fontWeight: "600" }}>
              {SETTINGS.help.title}
            </Txt>
            <Txt variant="small">{SETTINGS.help.detail}</Txt>
          </View>
        </Pressable>

        <View style={{ gap: 8 }}>
          <Txt variant="label" style={{ paddingHorizontal: 4 }}>
            {SETTINGS.appearance.title}
          </Txt>
          <Segmented<Appearance>
            options={[
              { value: "system", label: SETTINGS.appearance.automatic, icon: IconSunMoon },
              { value: "day", label: SETTINGS.appearance.day, icon: IconSun },
              { value: "night", label: SETTINGS.appearance.night, icon: IconMoon },
            ]}
            value={appearance}
            onChange={(a) => {
              setAppearance(a);
            }}
          />
          <Txt variant="meta" style={{ paddingHorizontal: 4 }}>
            {SETTINGS.appearance.hint}
          </Txt>
        </View>

        <Section title={SETTINGS.privacy} footer={saveLabel(status)}>
          <Row
            link
            label={SETTINGS.whoCanMessage}
            detail={SETTINGS.whoCanMessageHint}
            value={whoCanMessageLabel(settings.allow_messages)}
            onPress={() => setWhoOpen(true)}
          />
          <Row
            link
            label={SETTINGS.nsfw.label}
            detail={nsfw.hint}
            value={nsfw.value}
            onPress={() => openWebsite("/settings")}
            accessibilityHint="Opens the website"
          />
          {showNsfw ? (
            <ToggleRow label={SETTINGS.blurNsfw} value={settings.blur_sensitive_content} onChange={(v) => update({ blur_sensitive_content: v })} />
          ) : null}
          <ToggleRow
            label={SETTINGS.openCws.label}
            detail={SETTINGS.openCws.hint}
            value={settings.expand_content_warnings}
            onChange={(v) => update({ expand_content_warnings: v })}
          />
          <ToggleRow
            label={SETTINGS.privateProfile}
            detail={SETTINGS.privateProfileHint}
            value={settings.make_profile_private}
            onChange={(v) => update({ make_profile_private: v })}
          />
          <ToggleRow
            label={SHOW_REACTED_COPY.label}
            detail={SHOW_REACTED_COPY.hint}
            value={settings.show_reacted_posts}
            onChange={(v) => update({ show_reacted_posts: v })}
          />
          <Row link label={SETTINGS.tags} value={String(tagCount)} onPress={() => router.push("/settings/tags")} />
          <Row link label={SETTINGS.mutedWords} onPress={() => router.push("/settings/muted-words")} />
          <Row
            link
            label={SETTINGS.people}
            value={peopleCount === null ? undefined : String(peopleCount)}
            onPress={() => router.push("/settings/people")}
          />
        </Section>

        <Section title={SETTINGS.account}>
          <Row
            link
            label={SETTINGS.profile}
            value={personName(profile?.display_name ?? account.displayName ?? null, username)}
            onPress={() => router.push("/settings/profile")}
          />
          <Row link label={SETTINGS.notifications} onPress={() => router.push("/settings/notifications")} />
          <Row
            link
            label={SETTINGS.security}
            value={securityOn === null ? undefined : onOff(securityOn)}
            onPress={() => router.push("/settings/security")}
          />
          <Row link label={SETTINGS.accounts} value={String(accountCount)} onPress={() => router.push("/settings/accounts")} />
          <Row link label={APPEAL_TEXT.title} detail="Appeal a moderator's decision" onPress={() => router.push("/appeal")} />
        </Section>

        <Section title={SETTINGS.data}>
          <Row
            link
            label={SETTINGS.download}
            detail={exporting ? "Sending…" : "We'll email you a download link"}
            onPress={emailExport}
          />
          <Row link label={SETTINGS.deleteAccount} tone="danger" onPress={() => router.push("/settings/delete-account")} />
        </Section>

        <Section title="About">
          <Row icon={IconExternalLink} label="Terms of service" onPress={() => openWebsite("/terms-of-service")} />
          <Row icon={IconExternalLink} label="Privacy policy" onPress={() => openWebsite("/privacy-policy")} />
          <Row icon={IconHelpCircle} label="Help and support" onPress={() => router.push("/support")} />
          <Row icon={IconMail} label="Contact us" detail={SUPPORT_EMAIL} onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} />
        </Section>

        <Txt variant="meta" style={{ paddingHorizontal: 4 }}>
          {SETTINGS.signedInAs(username)} ·{" "}
          <Txt variant="meta" accessibilityRole="button" style={{ textDecorationLine: "underline" }} onPress={() => signOut(userId)}>
            {signOutLabel(username, accountCount > 1)}
          </Txt>
        </Txt>
        <Txt variant="meta" style={{ textAlign: "center" }}>
          Ostracon {APP_VERSION}
        </Txt>
      </ScrollView>

      <Sheet open={whoOpen} onClose={() => setWhoOpen(false)} title={SETTINGS.whoCanMessage}>
        <View accessibilityRole="radiogroup" style={{ paddingBottom: 8 }}>
          {WHO_CAN_MESSAGE.map((o) => {
            const on = settings.allow_messages === o.value;
            return (
              <Row
                key={o.value}
                label={o.label}
                right={on ? <Icon icon={IconCheck} size={20} tone="coral" /> : undefined}
                onPress={() => {
                  if (!on) update({ allow_messages: o.value });
                  setWhoOpen(false);
                }}
              />
            );
          })}
        </View>
      </Sheet>
    </Screen>
  );
}

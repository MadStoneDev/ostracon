import { router, useFocusEffect } from "expo-router";
import { APPEAL_TEXT } from "@ostracon/shared/appeals";
import { useCallback, useState, type ComponentProps } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { friendlyError } from "@/api/http";
import {
  IconBook,
  IconCheck,
  IconHeart,
  IconHelpCircle,
  IconMail,
  IconMoon,
  IconShield,
  IconSun,
  IconSunMoon,
} from "@/components/icons";
import { NsfwSetting } from "@/components/NsfwSetting";
import { WebOnlyRow } from "@/components/WebOnly";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { Icon, Row, Screen, Section, Segmented, Sheet, ToggleRow, Txt } from "@/components/ui";
import { APP_VERSION } from "@/config";
import { useEntitlements } from "@/hooks/useEntitlements";
import { canUse } from "@/lib/entitlements";
import { STORY_STATS_COPY } from "@ostracon/shared/story-stats";
import { saveLabel, useSettings } from "@/hooks/useSettings";
import { hasPin } from "@/lib/pin-store";
import { WHO_CAN_MESSAGE } from "@/lib/settings";
import { SETTINGS, onOff, signOutLabel, whoCanMessageLabel } from "@ostracon/shared/account-copy";
import { SHOW_REACTED_COPY } from "@ostracon/shared/profile-tabs";
import { personName } from "@ostracon/shared/display-name";
import type { WebOnlySetting } from "@ostracon/shared/app-config";
import { SUPPORT_EMAIL } from "@ostracon/shared/legal";
import { useAccounts, useSession } from "@/state/accounts";
import { refreshAppConfig, useAppConfig, useWebOnly } from "@/state/app-config";
import { useColors, useTheme, type Appearance } from "@/theme/theme";
import { RADII, SPACE } from "@/theme/tokens";

/**
 * Settings (Settings.dc.html): the help card first, then Appearance,
 * Privacy & content, Account and Your data, as on the web
 * (apps/web/src/components/settings/settings-home.tsx). Switches save as you
 * flip them; rows with › open a page. A setting the server marks as web
 * only (F.37) opens the website instead. Ostracon+ lists a supporter's perks;
 * for everyone else it says "Coming soon" (G.2).
 */
export default function Settings() {
  const c = useColors();
  const { appearance, setAppearance } = useTheme();
  const { settings, status, update, showNsfw } = useSettings();
  const { adultContent } = useAppConfig();
  const [refreshing, setRefreshing] = useState(false);
  const { api, supabase, userId, account, profile } = useSession();
  const { list, signOut, refresh } = useAccounts();
  const toast = useToast();
  const plus = useEntitlements();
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
      <ScrollView
        contentContainerStyle={{ padding: SPACE.screen, gap: 18, paddingBottom: 48 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={c.pencil}
            onRefresh={() => {
              setRefreshing(true);
              void Promise.allSettled([refreshAppConfig(), refresh()]).finally(() => setRefreshing(false));
            }}
          />
        }
      >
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
          <Setting
            setting="who_can_message"
            link
            label={SETTINGS.whoCanMessage}
            detail={SETTINGS.whoCanMessageHint}
            value={whoCanMessageLabel(settings.allow_messages)}
            onPress={() => setWhoOpen(true)}
          />
          <NsfwSetting showNsfw={showNsfw} />
          {showNsfw && adultContent ? (
            <Toggle
              setting="blur_nsfw"
              label={SETTINGS.blurNsfw}
              value={settings.blur_sensitive_content}
              onChange={(v) => update({ blur_sensitive_content: v })}
            />
          ) : null}
          <Toggle
            setting="open_cws"
            label={SETTINGS.openCws.label}
            detail={SETTINGS.openCws.hint}
            value={settings.expand_content_warnings}
            onChange={(v) => update({ expand_content_warnings: v })}
          />
          <Toggle
            setting="private_profile"
            label={SETTINGS.privateProfile}
            detail={SETTINGS.privateProfileHint}
            value={settings.make_profile_private}
            onChange={(v) => update({ make_profile_private: v })}
          />
          <Toggle
            setting="show_reacted"
            label={SHOW_REACTED_COPY.label}
            detail={SHOW_REACTED_COPY.hint}
            value={settings.show_reacted_posts}
            onChange={(v) => update({ show_reacted_posts: v })}
          />
          <Setting setting="tags" link label={SETTINGS.tags} value={String(tagCount)} onPress={() => router.push("/settings/tags")} />
          <Setting setting="muted_words" link label={SETTINGS.mutedWords} onPress={() => router.push("/settings/muted-words")} />
          <Setting
            setting="people"
            link
            label={SETTINGS.people}
            value={peopleCount === null ? undefined : String(peopleCount)}
            onPress={() => router.push("/settings/people")}
          />
        </Section>

        <Section title={SETTINGS.account}>
          <Setting
            setting="profile"
            link
            label={SETTINGS.profile}
            value={personName(profile?.display_name ?? account.displayName ?? null, username)}
            onPress={() => router.push("/settings/profile")}
          />
          <Setting setting="notifications" link label={SETTINGS.notifications} onPress={() => router.push("/settings/notifications")} />
          <Row
            link
            label={SETTINGS.security}
            value={securityOn === null ? undefined : onOff(securityOn)}
            onPress={() => router.push("/settings/security")}
          />
          <Row link label="Ostracon+" value={plus.loaded ? (plus.plus ? "Active" : "Coming soon") : undefined} onPress={() => router.push("/settings/plus")} />
          {/* An Ostracon+ perk: only supporters see the row. */}
          {canUse(plus, "stats") ? (
            <Row link label={STORY_STATS_COPY.title} detail={STORY_STATS_COPY.private} onPress={() => router.push("/story-stats")} />
          ) : null}
          <Row link label={SETTINGS.accounts} value={String(accountCount)} onPress={() => router.push("/settings/accounts")} />
          <Setting setting="appeals" link label={APPEAL_TEXT.title} detail="Appeal a moderator's decision" onPress={() => router.push("/appeals")} />
        </Section>

        <Section title={SETTINGS.data}>
          <Setting
            setting="download_data"
            link
            label={SETTINGS.download}
            detail={exporting ? "Sending…" : "We'll email you a download link"}
            onPress={emailExport}
          />
          <Row link label={SETTINGS.deleteAccount} tone="danger" onPress={() => router.push("/settings/delete-account")} />
        </Section>

        <Section title="About">
          <Row icon={IconBook} label="Terms of service" onPress={() => router.push("/legal/terms")} />
          <Row icon={IconShield} label="Privacy policy" onPress={() => router.push("/legal/privacy")} />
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
          {APP_VERSION}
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

/** A row that opens a page or a sheet, or the website while the server says so. */
function Setting({ setting, ...row }: { setting: WebOnlySetting } & ComponentProps<typeof Row>) {
  return useWebOnly(setting) ? <WebOnlyRow setting={setting} label={row.label} value={row.value} /> : <Row {...row} />;
}

/** The same for a switch: its row then shows On or Off. */
function Toggle({ setting, ...row }: { setting: WebOnlySetting } & ComponentProps<typeof ToggleRow>) {
  return useWebOnly(setting) ? <WebOnlyRow setting={setting} label={row.label} value={onOff(row.value)} /> : <ToggleRow {...row} />;
}

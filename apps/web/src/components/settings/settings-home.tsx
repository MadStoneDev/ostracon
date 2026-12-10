"use client";

import { useState } from "react";
import { IconHeart } from "@tabler/icons-react";

import { signOutCurrentAccount } from "@/actions/account-actions";
import { wipeActiveWebCache } from "@/lib/view-cache";
import { browserPushToken } from "@/lib/push/browser";
import { AFTER_SWITCH_PATH, signOutLabel, loadFresh } from "@/lib/accounts/switching";
import { useCurrentAccount } from "@/components/account/current-account";
import AppearanceSettings from "@/components/profile/appearance-settings";
import AccountDataControls from "@/components/profile/account-data-controls";
import { CrisisDialog } from "@/components/crisis/need-help-now";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  SaveStatus,
  SettingsControlRow,
  SettingsLinkRow,
  SettingsPage,
  SettingsSection,
  SettingsSwitchRow,
} from "@/components/settings/settings-ui";
import { useUserSettings } from "@/components/settings/use-user-settings";
import type { UserSettings } from "@/types/settings.types";

const WHO_CAN_MESSAGE: Record<UserSettings["allow_messages"], string> = {
  none: "No one",
  followers: "People I follow",
  everyone: "Everyone",
};

/**
 * Settings (Settings.dc.html): "Need help now?" first, then Appearance,
 * Privacy & content, Account and Your data. Switches save as you flip
 * them; rows with › open a page.
 */
export default function SettingsHome({
  username,
  displayName,
  counts,
  security,
  plus,
}: {
  username: string;
  displayName: string | null;
  counts: { tags?: number; people: number };
  security: { twoFactor: boolean; pin: boolean };
  plus: { active: boolean; priceLabel: string };
}) {
  const { settings, loadError, status, update, setNsfw } = useUserSettings();
  const [helpOpen, setHelpOpen] = useState(false);
  const [nsfwSaving, setNsfwSaving] = useState(false);
  const [nsfwError, setNsfwError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const toggleNsfw = async (on: boolean) => {
    setNsfwSaving(true);
    setNsfwError(null);
    const res = await setNsfw(on);
    setNsfwSaving(false);
    if (!res.success) setNsfwError(res.error || "Couldn't save that");
  };

  const { otherAccounts } = useCurrentAccount();
  const accountCount = 1 + otherAccounts.length;

  // The active account only; another account on this browser takes over.
  const signOut = async () => {
    setSigningOut(true);
    wipeActiveWebCache();
    try {
      const { next } = await signOutCurrentAccount(await browserPushToken());
      loadFresh(next ? AFTER_SWITCH_PATH : "/");
    } catch {
      setSigningOut(false);
    }
  };

  const tagCount = settings
    ? (settings.content_tag_blocklist?.length ?? 0) + (settings.content_tag_mutelist?.length ?? 0)
    : counts.tags;
  const securityOn = security.twoFactor || security.pin;

  return (
    <SettingsPage>
      {/* The TopBar names the page on phones. */}
      <h1 className="hidden pt-2 font-reading text-h1 font-medium lg:block">Settings</h1>

      <CrisisDialog
        open={helpOpen}
        onOpenChange={setHelpOpen}
        trigger={
          <button
            type="button"
            className="press-card flex items-center gap-3 rounded-card border border-coral/60 bg-coral-tint px-4 py-3.5 text-left"
          >
            <IconHeart size={22} className="shrink-0 text-ink" aria-hidden="true" />
            <span className="flex flex-col">
              <span className="text-ui-lg font-semibold">Need help now?</span>
              <span className="text-ui-sm text-ink">Lifeline 13 11 14 · Emergency 000</span>
            </span>
          </button>
        }
      />

      <AppearanceSettings />

      <SettingsSection
        title="Privacy & content"
        footer={settings ? <SaveStatus status={status} /> : null}
      >
        {!settings ? (
          <p className="px-4 py-4 text-ui text-pencil">{loadError ? "Couldn't load your settings." : "Loading…"}</p>
        ) : (
          <>
            <SettingsControlRow label="Who can message me" htmlFor="allow-messages">
              <Select
                value={settings.allow_messages}
                onValueChange={(v) => update({ allow_messages: v as UserSettings["allow_messages"] })}
              >
                <SelectTrigger id="allow-messages" className="h-11 w-auto min-w-[10.5rem] rounded-field border-rule-strong">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(WHO_CAN_MESSAGE) as UserSettings["allow_messages"][]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {WHO_CAN_MESSAGE[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </SettingsControlRow>
            <SettingsSwitchRow
              id="show-nsfw"
              label="Show NSFW posts"
              hint={
                settings.date_of_birth
                  ? "Web only. Your apps follow this setting."
                  : "Web only. Add your date of birth (Display name & profile) first."
              }
              checked={!!settings.allow_sensitive_content}
              onChange={toggleNsfw}
              disabled={!settings.date_of_birth || nsfwSaving}
              error={nsfwError}
            />
            {settings.allow_sensitive_content && (
              <SettingsSwitchRow
                id="blur-nsfw"
                label="Blur NSFW posts until tapped"
                checked={settings.blur_sensitive_content}
                onChange={(on) => update({ blur_sensitive_content: on })}
              />
            )}
            <SettingsSwitchRow
              id="open-cws"
              label="Open content warnings automatically"
              hint="Posts with a CW start expanded."
              checked={!!settings.expand_content_warnings}
              onChange={(on) => update({ expand_content_warnings: on })}
            />
            <SettingsSwitchRow
              id="private-profile"
              label="Make my profile private"
              checked={!!settings.make_profile_private}
              onChange={(on) => update({ make_profile_private: on })}
            />
            <SettingsLinkRow label="Blocked & muted tags" value={tagCount ?? undefined} href="/settings/content" />
            <SettingsLinkRow label="Blocked & muted people" value={counts.people} href="/settings/people" />
          </>
        )}
      </SettingsSection>

      <SettingsSection title="Account">
        <SettingsLinkRow
          label="Display name & profile"
          value={<span className="max-w-[9rem] truncate">{displayName?.trim() || `@${username}`}</span>}
          href="/settings/profile"
        />
        <SettingsLinkRow label="Notifications" href="/settings/notifications" />
        <SettingsLinkRow label="Security · 2FA & PIN lock" value={securityOn ? "On" : "Off"} href="/settings/security" />
        <SettingsLinkRow
          label="Ostracon+"
          value={
            plus.active ? (
              "Active"
            ) : (
              <span className="font-medium text-coral-ink">{plus.priceLabel}</span>
            )
          }
          href="/settings/subscription"
        />
        <SettingsLinkRow label="Your stats" hint="Only you can see these." href="/profile/analytics" />
        <SettingsLinkRow label="Signed-in accounts" value={String(accountCount)} href="/settings/accounts" />
      </SettingsSection>

      <AccountDataControls username={username} />

      <p className="mx-1 text-ui-xs text-pencil">
        Signed in as @{username} ·{" "}
        <button
          type="button"
          onClick={signOut}
          disabled={signingOut}
          className="tap-extend text-pencil underline underline-offset-2 hover:text-ink"
        >
          {signOutLabel(username, accountCount > 1)}
        </button>
      </p>
    </SettingsPage>
  );
}

"use client";

import { useState } from "react";
import { IconHeart } from "@tabler/icons-react";

import { signOutCurrentAccount } from "@/actions/account-actions";
import { wipeActiveWebCache } from "@/lib/view-cache";
import { browserPushToken } from "@/lib/push/browser";
import { AFTER_SWITCH_PATH, signOutLabel, loadFresh } from "@/lib/accounts/switching";
import { useCurrentAccount } from "@/components/account/current-account";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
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
import { SETTINGS, WHO_CAN_MESSAGE } from "@ostracon/shared/account-copy";
import { SHOW_REACTED_COPY } from "@ostracon/shared/profile-tabs";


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
  version,
}: {
  username: string;
  displayName: string | null;
  counts: { tags?: number; people: number; mutedWords?: number | null };
  security: { twoFactor: boolean; pin: boolean };
  /**
   * Ostracon+: `active` (a subscription), `stats` (the Your stats perk),
   * and `priceLabel` only while it's on sale (null until Phase G, F.31).
   */
  plus: { active: boolean; stats: boolean; priceLabel: string | null };
  /** "Ostracon <version> · <commit>" (src/lib/version.ts). */
  version: string;
}) {
  const { settings, loadError, status, update, setNsfw } = useUserSettings();
  const [helpOpen, setHelpOpen] = useState(false);
  const [nsfwSaving, setNsfwSaving] = useState(false);
  const [nsfwError, setNsfwError] = useState<string | null>(null);
  const [askNsfw, setAskNsfw] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  // Turning it on asks first, as in the app (G.2); turning it off doesn't.
  const saveNsfw = async (on: boolean) => {
    setNsfwSaving(true);
    setNsfwError(null);
    const res = await setNsfw(on);
    setNsfwSaving(false);
    setAskNsfw(false);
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
            <IconHeart size={22} className="shrink-0 text-coral-ink" aria-hidden="true" />
            <span className="flex flex-col">
              <span className="text-ui-lg font-semibold">{SETTINGS.help.title}</span>
              <span className="text-ui-sm text-ink">{SETTINGS.help.detail}</span>
            </span>
          </button>
        }
      />

      <Sheet open={askNsfw} onOpenChange={(open) => !nsfwSaving && setAskNsfw(open)}>
        <SheetContent title={SETTINGS.nsfw.confirmTitle} description={SETTINGS.nsfw.confirmBody}>
          <div className="flex flex-col gap-2 px-gutter pb-4 pt-2 sm:px-6 sm:pb-6">
            <Button block loading={nsfwSaving} onClick={() => void saveNsfw(true)}>
              {SETTINGS.nsfw.confirm}
            </Button>
            <Button block variant="ghost" disabled={nsfwSaving} onClick={() => setAskNsfw(false)}>
              {SETTINGS.nsfw.cancel}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      <AppearanceSettings />

      <SettingsSection
        title="Privacy & content"
        footer={settings ? <SaveStatus status={status} /> : null}
      >
        {!settings ? (
          <p className="px-4 py-4 text-ui text-pencil">{loadError ? "Couldn't load your settings." : "Loading…"}</p>
        ) : (
          <>
            <SettingsControlRow label={SETTINGS.whoCanMessage} hint={SETTINGS.whoCanMessageHint} htmlFor="allow-messages">
              <Select
                value={settings.allow_messages}
                onValueChange={(v) => update({ allow_messages: v as UserSettings["allow_messages"] })}
              >
                <SelectTrigger id="allow-messages" className="h-11 w-auto min-w-[10.5rem] rounded-field border-rule-strong">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {WHO_CAN_MESSAGE.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </SettingsControlRow>
            <SettingsSwitchRow
              id="show-nsfw"
              label="Show NSFW posts"
              hint={
                settings.date_of_birth ? SETTINGS.nsfw.hint : SETTINGS.nsfw.hintNeedsDob
              }
              checked={!!settings.allow_sensitive_content}
              onChange={(on) => (on ? setAskNsfw(true) : void saveNsfw(false))}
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
              label={SETTINGS.privateProfile}
              hint={SETTINGS.privateProfileHint}
              checked={!!settings.make_profile_private}
              onChange={(on) => update({ make_profile_private: on })}
            />
            <SettingsSwitchRow
              id="show-reacted"
              label={SHOW_REACTED_COPY.label}
              hint={SHOW_REACTED_COPY.hint}
              checked={settings.show_reacted_posts !== false}
              onChange={(on) => update({ show_reacted_posts: on })}
            />
            <SettingsLinkRow label={SETTINGS.tags} value={tagCount ?? undefined} href="/settings/content" />
            <SettingsLinkRow
              label={SETTINGS.mutedWords}
              value={counts.mutedWords ?? undefined}
              href="/settings/muted-words"
            />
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
            ) : plus.priceLabel ? (
              <span className="font-medium text-coral-ink">{plus.priceLabel}</span>
            ) : (
              "Coming soon"
            )
          }
          href="/settings/subscription"
        />
        {/* An Ostracon+ perk: only supporters see the row (F.31). */}
        {plus.stats && <SettingsLinkRow label="Story stats" hint="Only you can see these." href="/profile/analytics" />}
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
      <p className="mx-1 text-ui-xs text-pencil">{version}</p>
    </SettingsPage>
  );
}

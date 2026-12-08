"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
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
  SettingsSection,
  SettingsSwitchRow,
} from "@/components/settings/settings-ui";
import { useUserSettings } from "@/components/settings/use-user-settings";
import { toast } from "@/hooks/use-toast";
import type { UserSettings } from "@/types/settings.types";
import { browserPushUse } from "@/actions/account-actions";

const PUSH_SWITCHES: {
  key: keyof UserSettings["push_notifications"];
  label: string;
  staffOnly?: boolean;
}[] = [
  { key: "messages", label: "Messages and message requests" },
  { key: "replies", label: "Replies to my posts" },
  { key: "reactions", label: "Reactions to my posts" },
  { key: "follows", label: "New followers" },
  { key: "stories", label: "New chapters in stories I follow" },
  { key: "priority_reports", label: "Top-priority reports (staff)", staffOnly: true },
];

type PushState = "unsupported" | "off" | "on" | "denied";

/**
 * Whether this browser can push, and whether it pushes for this account. One
 * browser subscription serves every account signed in here, each with its own
 * push_tokens row, so "on" means this account has a row for it.
 */
async function detectPush(): Promise<PushState> {
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "off";
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return "off";
    const { mine } = await browserPushUse(JSON.stringify(sub.toJSON()));
    return mine ? "on" : "off";
  } catch {
    return "off";
  }
}

/** Settings → Notifications: this browser's pushes, what to push, and the email digest. */
export default function NotificationSettings({ isStaff }: { isStaff: boolean }) {
  const { settings, loadError, status, update } = useUserSettings();
  const [push, setPush] = useState<PushState>("off");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void detectPush().then((state) => alive && setPush(state));
    return () => {
      alive = false;
    };
  }, []);

  const togglePush = async () => {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      if (push === "on") {
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          const token = JSON.stringify(sub.toJSON());
          await fetch("/api/push/subscribe", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token }),
          });
          // Other accounts on this browser keep their pushes.
          const { shared } = await browserPushUse(token).catch(() => ({ shared: true }));
          if (!shared) await sub.unsubscribe();
        }
        setPush("off");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPush(permission === "denied" ? "denied" : "off");
        return;
      }
      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!vapidKey) {
        toast({ title: "Push notifications aren't set up yet", variant: "destructive" });
        return;
      }
      // Reuse the subscription another account here may already have.
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKey }));
      await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: JSON.stringify(sub.toJSON()), platform: "web" }),
      });
      setPush("on");
    } catch {
      toast({ title: "Couldn't change push notifications", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SettingsSection title="This browser">
        <SettingsControlRow
          label="Push notifications"
          hint={
            push === "unsupported"
              ? "This browser can't show push notifications."
              : push === "denied"
                ? "Blocked in your browser's site settings."
                : push === "on"
                  ? "On for this browser."
                  : "Get a notification when something happens."
          }
        >
          {push !== "unsupported" && push !== "denied" && (
            <Button variant="secondary" size="sm" onClick={togglePush} loading={busy}>
              {push === "on" ? "Turn off" : "Turn on"}
            </Button>
          )}
        </SettingsControlRow>
      </SettingsSection>

      {!settings ? (
        <p className="text-ui text-pencil">{loadError ? "Couldn't load your settings." : "Loading…"}</p>
      ) : (
        <>
          <SettingsSection
            title="Send me a push for"
            footer="Bursts are grouped, at most one a minute. Muted conversations never send pushes."
          >
            {PUSH_SWITCHES.filter((sw) => !sw.staffOnly || isStaff).map((sw) => (
              <SettingsSwitchRow
                key={sw.key}
                id={`push-${sw.key}`}
                label={sw.label}
                checked={settings.push_notifications?.[sw.key] !== false}
                onChange={(on) => update({ push_notifications: { ...settings.push_notifications, [sw.key]: on } })}
              />
            ))}
          </SettingsSection>

          <SettingsSection title="Email">
            <SettingsControlRow label="Email digest" htmlFor="email-digest">
              <Select
                value={settings.email_digest_frequency || "never"}
                onValueChange={(v) => update({ email_digest_frequency: v as UserSettings["email_digest_frequency"] })}
              >
                <SelectTrigger id="email-digest" className="h-11 w-auto min-w-[8rem] rounded-field border-rule-strong">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="never">Never</SelectItem>
                  <SelectItem value="daily">Daily</SelectItem>
                  <SelectItem value="weekly">Weekly</SelectItem>
                </SelectContent>
              </Select>
            </SettingsControlRow>
          </SettingsSection>
          <SaveStatus status={status} />
        </>
      )}
    </>
  );
}

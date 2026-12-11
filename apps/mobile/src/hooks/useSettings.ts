import { useCallback, useEffect, useRef, useState } from "react";
import { saveStatusText } from "@ostracon/shared/account-copy";
import { readSettings, settingsToSave, type AppSettings } from "@/lib/settings";
import { useAccounts, useSession } from "@/state/accounts";

export type SaveState = "idle" | "saving" | "saved" | "error";

/**
 * The account's settings, saved shortly after each change (one write for a
 * few quick switches), as the web's useUserSettings does: an upsert of the
 * whole settings object on profile_private, never the NSFW opt-in.
 */
export function useSettings() {
  const { supabase, userId, privateProfile } = useSession();
  const { refresh } = useAccounts();
  const stored = useRef<Record<string, unknown>>(privateProfile?.settings ?? {});
  const [settings, setSettings] = useState<AppSettings>(() => readSettings(privateProfile?.settings));
  const [status, setStatus] = useState<SaveState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<Partial<AppSettings>>({});

  const flush = useCallback(async () => {
    const patch = pending.current;
    if (!Object.keys(patch).length) return;
    pending.current = {};
    const next = settingsToSave(stored.current, patch);
    setStatus("saving");
    const { error } = await supabase.from("profile_private").upsert({ user_id: userId, settings: next });
    if (error) {
      setStatus("error");
      return;
    }
    stored.current = next;
    setStatus("saved");
    refresh();
  }, [supabase, userId, refresh]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      void flush();
    },
    [flush],
  );

  const update = useCallback(
    (patch: Partial<AppSettings>) => {
      setSettings((s) => ({ ...s, ...patch }));
      pending.current = { ...pending.current, ...patch };
      setStatus("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 400);
    },
    [flush],
  );

  return { settings, status, update, showNsfw: !!privateProfile?.show_nsfw };
}

/** The line under a section that saves as you change it (same words as the web). */
export function saveLabel(status: SaveState): string | undefined {
  return saveStatusText(status) || undefined;
}

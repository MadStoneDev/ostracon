"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { settingsService } from "@/lib/settings";
import { setNsfwOptIn } from "@/actions/content-settings-actions";
import { saveDateOfBirthAction } from "@/actions/date-of-birth-actions";
import { resetReaderPrefs } from "@/hooks/use-reader-prefs";
import type { UserSettings } from "@/types/settings.types";

export type SaveState = "idle" | "saving" | "saved" | "error";

/**
 * The signed-in user's settings (profile_private.settings), saved as they
 * change: each change is written after a short pause, so flipping a few
 * switches is one write. Date of birth and the NSFW opt-in are saved on
 * their own (saveDateOfBirth, setNsfw): the database treats them
 * specially.
 */
export function useUserSettings() {
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [status, setStatus] = useState<SaveState>("idle");
  const pending = useRef<UserSettings | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    settingsService
      .getUserSettings()
      .then((s) => alive && setSettings(s))
      .catch(() => alive && setLoadError(true));
    return () => {
      alive = false;
    };
  }, []);

  const flush = useCallback(async () => {
    const next = pending.current;
    if (!next) return;
    pending.current = null;
    setStatus("saving");
    try {
      // Date of birth only goes through saveDateOfBirth.
      await settingsService.updateUserSettings({ ...next, date_of_birth: "" });
      resetReaderPrefs();
      setStatus("saved");
    } catch {
      setStatus("error");
    }
  }, []);

  // Write anything still waiting when the page goes.
  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
      void flush();
    },
    [flush],
  );

  const update = useCallback(
    (patch: Partial<UserSettings>) => {
      setSettings((prev) => {
        if (!prev) return prev;
        const next = { ...prev, ...patch };
        pending.current = next;
        return next;
      });
      setStatus("saving");
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), 400);
    },
    [flush],
  );

  /**
   * Set once (YYYY-MM-DD): the same checks as the app's
   * (src/lib/server/date-of-birth.ts); the database refuses changes after that.
   */
  const saveDateOfBirth = useCallback(async (ymd: string): Promise<{ ok: true } | { ok: false; error: string }> => {
    try {
      const res = await saveDateOfBirthAction(ymd);
      if (!res.success) return { ok: false, error: res.error };
      setSettings((prev) => (prev ? { ...prev, date_of_birth: res.dateOfBirth } : prev));
      return { ok: true };
    } catch {
      return { ok: false, error: "Something went wrong. Please try again." };
    }
  }, []);

  /** The NSFW opt-in: the server saves it (setNsfwOptIn; the app uses PUT /api/me/nsfw). */
  const setNsfw = useCallback(async (on: boolean) => {
    const res = await setNsfwOptIn(on);
    if (res.success) setSettings((prev) => (prev ? { ...prev, allow_sensitive_content: on } : prev));
    return res;
  }, []);

  return { settings, loadError, status, update, saveDateOfBirth, setNsfw };
}

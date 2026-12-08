"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

/**
 * The signed-in reader's display preferences, read once per page load and
 * shared by every post card. `expandContentWarnings`: show posts with a
 * content warning already open (Settings).
 */
export type ReaderPrefs = { expandContentWarnings: boolean; userId: string | null };

const DEFAULTS: ReaderPrefs = { expandContentWarnings: false, userId: null };
let cached: Promise<ReaderPrefs> | null = null;

function load(): Promise<ReaderPrefs> {
  if (!cached) {
    cached = (async () => {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) return DEFAULTS;
        const { data } = await supabase
          .from("profile_private")
          .select("settings")
          .eq("user_id", user.id)
          .maybeSingle();
        const settings = (data?.settings ?? {}) as { expand_content_warnings?: unknown };
        return {
          expandContentWarnings: settings.expand_content_warnings === true,
          userId: user.id,
        };
      } catch {
        return DEFAULTS;
      }
    })();
  }
  return cached;
}

/** Forget the cached prefs (after the reader changes them in settings). */
export function resetReaderPrefs() {
  cached = null;
}

export function useReaderPrefs(): ReaderPrefs & { loaded: boolean } {
  const [prefs, setPrefs] = useState<ReaderPrefs & { loaded: boolean }>({
    ...DEFAULTS,
    loaded: false,
  });
  useEffect(() => {
    let alive = true;
    load().then((p) => {
      if (alive) setPrefs({ ...p, loaded: true });
    });
    return () => {
      alive = false;
    };
  }, []);
  return prefs;
}

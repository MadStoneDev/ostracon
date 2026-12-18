import { createClient } from "@/utils/supabase/client";
import { UserSettings } from "@/types/settings.types";
import { defaultSettings } from "@/data/defaults/settings";
import { withoutServerOnlySettings } from "@ostracon/shared/settings-server-only";

export interface SettingsAPI {
  getUserSettings(): Promise<UserSettings>;
  updateUserSettings(settings: Partial<UserSettings>): Promise<void>;
}

class SupabaseSettings implements SettingsAPI {
  async getUserSettings(): Promise<UserSettings> {
    try {
      const supabase = createClient();

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError || !user) throw new Error("Not authenticated");

      // Settings and date of birth live in the owner-only profile_private
      // table. No row yet means default settings.
      const { data: privateData, error: settingsError } = await supabase
        .from("profile_private")
        .select("settings, date_of_birth, show_nsfw")
        .eq("user_id", user.id)
        .maybeSingle();

      if (settingsError) {
        console.error("Error fetching settings:", settingsError);
        throw new Error("Failed to fetch settings");
      }

      // Merge with default settings and return
      // allow_sensitive_content mirrors the server-only NSFW opt-in
      // (profile_private.show_nsfw); it's changed with setNsfwOptIn.
      return {
        ...defaultSettings,
        ...(privateData?.settings || {}),
        date_of_birth: privateData?.date_of_birth || null,
        allow_sensitive_content: !!privateData?.show_nsfw,
      };
    } catch (error) {
      console.error("Error in getUserSettings:", error);
      return defaultSettings;
    }
  }

  async updateUserSettings(settings: Partial<UserSettings>): Promise<void> {
    // date_of_birth has its own route; allow_sensitive_content isn't a
    // stored setting (the NSFW opt-in is server-only).
    const { date_of_birth: _dob, allow_sensitive_content: _nsfw, ...otherSettings } = settings;
    void _dob;
    void _nsfw;

    // Server-only keys (packages/shared/src/settings-server-only.ts) are
    // never sent: the server refuses adding or changing them.
    const response = await fetch("/api/me/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ settings: withoutServerOnlySettings(otherSettings) }),
      // Saving as the page goes away still finishes.
      keepalive: true,
    });
    // Callers show the failure (Settings' "Couldn't save").
    if (!response.ok) throw new Error("Could not update settings");
  }
}

export const createSettingsService = (): SettingsAPI => {
  return new SupabaseSettings();
};

export const settingsService = createSettingsService();

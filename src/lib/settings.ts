import { createClient } from "@/utils/supabase/client";
import { UserSettings } from "@/types/settings.types";
import { defaultSettings } from "@/data/defaults/settings";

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
        .select("settings, date_of_birth")
        .eq("user_id", user.id)
        .maybeSingle();

      if (settingsError) {
        console.error("Error fetching settings:", settingsError);
        throw new Error("Failed to fetch settings");
      }

      // Merge with default settings and return
      return {
        ...defaultSettings,
        ...(privateData?.settings || {}),
        date_of_birth: privateData?.date_of_birth || null,
      };
    } catch (error) {
      console.error("Error in getUserSettings:", error);
      return defaultSettings;
    }
  }

  async updateUserSettings(settings: Partial<UserSettings>): Promise<void> {
    // This will now separately handle date_of_birth
    const { date_of_birth, ...otherSettings } = settings;

    try {
      const supabase = createClient();

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError || !user) throw new Error("Not authenticated");

      // Settings and date of birth live in profile_private. The database only
      // accepts date of birth once (and only for users who meet the minimum age),
      // so it is written separately and a rejection doesn't block other settings.
      if (date_of_birth) {
        await supabase
          .from("profile_private")
          .upsert({ user_id: user.id, date_of_birth });
      }

      const { error: settingsError } = await supabase
        .from("profile_private")
        .upsert({ user_id: user.id, settings: otherSettings });
      if (settingsError) throw settingsError;
    } catch (error) {
      console.error("Could not update settings. Try again later.");
    }
  }
}

export const createSettingsService = (): SettingsAPI => {
  return new SupabaseSettings();
};

export const settingsService = createSettingsService();

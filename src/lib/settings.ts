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

      const [
        { data: userData, error: settingsError },
        { data: privateData },
      ] = await Promise.all([
        supabase.from("profiles").select("settings").eq("id", user.id).single(),
        // Date of birth is private (owner-only table), not on profiles
        supabase
          .from("profile_private")
          .select("date_of_birth")
          .eq("user_id", user.id)
          .maybeSingle(),
      ]);

      if (settingsError) {
        console.error("Error fetching settings:", settingsError);
        throw new Error("Failed to fetch settings");
      }

      // Merge with default settings and return
      return {
        ...defaultSettings,
        ...(userData?.settings || {}),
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

      // Date of birth lives in profile_private. The database only accepts it
      // once (and only for users who meet the minimum age).
      if (date_of_birth) {
        await supabase
          .from("profile_private")
          .upsert({ user_id: user.id, date_of_birth });
      }

      // Update settings column for other settings
      const { error: settingsError } = await supabase
        .from("profiles")
        .update({ settings: otherSettings })
        .eq("id", user.id);
    } catch (error) {
      console.error("Could not update settings. Try again later.");
    }
  }
}

export const createSettingsService = (): SettingsAPI => {
  return new SupabaseSettings();
};

export const settingsService = createSettingsService();

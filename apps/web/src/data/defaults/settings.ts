import { UserSettings } from "@/types/settings.types";

export const CURRENT_SETTINGS_VERSION = 1;

export const defaultSettings: UserSettings = {
  // Privacy
  date_of_birth: "",
  blur_sensitive_content: true,
  expand_content_warnings: false,

  content_tag_blocklist: [],
  content_tag_mutelist: [],

  make_profile_private: false,
  allow_messages: "followers", // 'everyone', 'followers', 'none'

  // Notifications
  email_notifications: {
    mentions: true,
    replies: true,
    follows: true,
    messages: true,
    reactions: true,
    system_updates: true,
  },

  push_notifications: {
    mentions: true,
    replies: true,
    follows: true,
    reactions: true,
    messages: true,
    stories: true,
    priority_reports: true,
  },

  email_digest_frequency: "never",

  _version: CURRENT_SETTINGS_VERSION,
};

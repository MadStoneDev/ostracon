export interface UserSettings {
  // Privacy
  date_of_birth: string;
  allow_sensitive_content: boolean;
  blur_sensitive_content: boolean;

  // Content tag filters (tag slugs)
  // Posts with any blocked tag are hidden entirely.
  // Posts with any muted tag are collapsed behind a "Show anyway" warning.
  content_tag_blocklist: string[];
  content_tag_mutelist: string[];

  make_profile_private: boolean;
  allow_messages: "followers" | "everyone" | "none";

  // Notifications
  email_notifications: {
    mentions: boolean;
    replies: boolean;
    follows: boolean;
    messages: boolean;
    reactions: boolean;
    system_updates: boolean;
  };

  // Each switch is read by src/lib/push/push-policy.ts; a missing one
  // counts as on.
  push_notifications: {
    mentions: boolean;
    replies: boolean;
    follows: boolean;
    reactions: boolean;
    messages: boolean;
    /** New chapters in stories (series) you follow. */
    stories: boolean;
    /** Staff only: top-priority reports. */
    priority_reports: boolean;
  };

  // Email digest
  email_digest_frequency: "never" | "daily" | "weekly";

  _version: number;
}

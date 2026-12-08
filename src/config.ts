/**
 * Build-time settings (EXPO_PUBLIC_* are inlined by Metro). See .env.example.
 */
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
/** The web app, which serves the JSON API (docs/api.md). No trailing slash. */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "https://ostracon.app").replace(/\/+$/, "");
export const WEBSITE_URL = (process.env.EXPO_PUBLIC_WEBSITE_URL ?? API_URL).replace(/\/+$/, "");
export const GIPHY_KEY = process.env.EXPO_PUBLIC_GIPHY_API_KEY ?? "";
/** EAS project id for Expo push tokens (set by `eas init`). */
export const EAS_PROJECT_ID = process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? "";

export const APP_VERSION = "0.6.0";

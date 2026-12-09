import { Platform } from "react-native";
import { CLIENT_HEADER, clientName } from "@/lib/client";

/** Sent on every request to the web app and to Supabase. */
export const CLIENT_HEADERS: Record<string, string> = { [CLIENT_HEADER]: clientName(Platform.OS) };

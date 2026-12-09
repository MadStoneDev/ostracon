import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { WEBSITE_URL } from "@/config";
import { destinationFor } from "./routes";

/** Open a web path in the app if it has the screen, else on the website. */
export function openPath(webPath: string | null | undefined) {
  const d = destinationFor(webPath);
  if (d.kind === "app") router.push(d.href as Parameters<typeof router.push>[0]);
  else WebBrowser.openBrowserAsync(`${WEBSITE_URL}${d.path}`);
}

export function openWebsite(path: string) {
  return WebBrowser.openBrowserAsync(`${WEBSITE_URL}${path}`);
}

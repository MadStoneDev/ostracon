import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Linking } from "react-native";
import { WEBSITE_URL } from "@/config";
import { WEB_ONLY_SETTINGS, type WebOnlySetting } from "@ostracon/shared/app-config";
import { openHref } from "./nav";
import { destinationFor, ownSitePath } from "./routes";
import { staffStatus } from "./staff";

/**
 * The only file that may open the Ostracon website (F.37; checked by
 * standalone.test.ts): Admin, for staff only (G.2), and the settings the
 * server marks as web only.
 */

/** Open a website path (a notification, a push, a link in a post) on the app's own screen. */
export function openPath(webPath: string | null | undefined) {
  const d = destinationFor(webPath, { staff: staffStatus.get() });
  if (d.kind === "app") openHref(d.href);
  else void openWebsite(d.path);
}

/** A setting listed in APP_WEB_ONLY_SETTINGS_*: its page on the website. */
export function openWebOnlySetting(setting: WebOnlySetting) {
  void openWebsite(WEB_ONLY_SETTINGS[setting]);
}

/** A link someone wrote (a post, a bio): our own pages open in the app, other sites in the browser. */
export function openLink(href: string) {
  const own = ownSitePath(href, WEBSITE_URL);
  if (own) openPath(own);
  else if (/^https?:/i.test(href)) WebBrowser.openBrowserAsync(href).catch(() => Linking.openURL(href).catch(() => {}));
  else Linking.openURL(href).catch(() => {});
}

/** The Contact screen, at any gate with someone signed in or at sign-in. */
export function openContact() {
  router.push("/contact");
}

function openWebsite(path: string) {
  return WebBrowser.openBrowserAsync(`${WEBSITE_URL}${path}`).catch(() => {});
}

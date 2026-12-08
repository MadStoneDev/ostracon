import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { openPath } from "@/lib/open";
import { ANDROID_CHANNELS, badgeCount, parsePushData, tapAction } from "@/lib/push";
import { useAccounts } from "@/state/accounts";
import { pendingLink } from "@/state/links";
import { useUnread } from "@/state/unread";
import { askOnce, syncRegistration } from "./registration";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/**
 * Push for every signed-in account: channels, permission (asked once, on
 * reaching the feed), token registration per account, the badge, and taps
 * (switching to the push's account first when it's another one).
 */
export function PushManager() {
  const { ready, list, current, gate, switchTo } = useAccounts();
  const unread = useUnread();
  const signedIn = list.accounts.map((a) => a.userId).join(",");
  const state = useRef({ currentId: current?.userId ?? null, signedIn: list.accounts.map((a) => a.userId), gate });

  useEffect(() => {
    state.current = { currentId: current?.userId ?? null, signedIn: list.accounts.map((a) => a.userId), gate };
  }, [current?.userId, list.accounts, gate]);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    for (const ch of ANDROID_CHANNELS) {
      Notifications.setNotificationChannelAsync(ch.id, {
        name: ch.name,
        description: ch.description,
        importance: AndroidImportance.DEFAULT,
      }).catch(() => {});
    }
  }, []);

  // Ask once at the feed, then register for everyone signed in.
  useEffect(() => {
    if (!ready || gate !== "app" || !signedIn) return;
    askOnce()
      .then((granted) => (granted ? syncRegistration(signedIn.split(",")) : undefined))
      .catch(() => {});
  }, [ready, gate, signedIn]);

  useEffect(() => {
    if (gate === "app") Notifications.setBadgeCountAsync(badgeCount(unread)).catch(() => {});
  }, [gate, unread]);

  const handled = useRef(new Set<string>());
  const [cold, setCold] = useState<Notifications.NotificationResponse | null>(null);

  const handle = useCallback(
    (response: Notifications.NotificationResponse) => {
      const id = response.notification.request.identifier;
      if (handled.current.has(id)) return;
      handled.current.add(id);
      const { currentId, signedIn: ids, gate: g } = state.current;
      const action = tapAction(parsePushData(response.notification.request.content.data), currentId, ids);
      if (action.kind === "ignore") return;
      if (action.kind === "switch") {
        pendingLink.set(action.url);
        switchTo(action.userId);
      } else if (g === "app") openPath(action.url);
      else pendingLink.set(action.url);
    },
    [switchTo],
  );

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      if (state.current.signedIn.length) handle(r);
      else setCold(r);
    });
    // Opened from a push at cold start: handled once the accounts are loaded.
    Notifications.getLastNotificationResponseAsync()
      .then((r) => r && setCold(r))
      .catch(() => {});
    return () => sub.remove();
  }, [handle]);

  useEffect(() => {
    if (!ready || !cold) return;
    handle(cold);
    setCold(null);
  }, [ready, cold, handle]);

  return null;
}
